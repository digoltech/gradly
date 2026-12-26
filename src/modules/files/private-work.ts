import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  type S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { AdmissionError } from "@/modules/admissions/rules";
import { scanResume } from "./scan";

export type PrivateFile = {
  objectKey: string;
  bytes: number;
  contentType: string;
};
export const scanLimit = 10 * 1024 * 1024;
export function signQuarantine(
  client: S3Client,
  Bucket: string,
  file: PrivateFile,
) {
  return getSignedUrl(
    client,
    new PutObjectCommand({
      Bucket,
      Key: "quarantine/" + file.objectKey,
      ContentType: file.contentType,
      ContentLength: file.bytes,
    }),
    {
      expiresIn: 300,
      signableHeaders: new Set(["content-type", "content-length"]),
    },
  );
}
export async function scanQuarantine(
  client: S3Client,
  Bucket: string,
  file: PrivateFile,
) {
  const Key = "quarantine/" + file.objectKey;
  const metadata = await client.send(new HeadObjectCommand({ Bucket, Key }), {
    abortSignal: AbortSignal.timeout(8000),
  });
  if (
    metadata.ContentLength !== file.bytes ||
    file.bytes > scanLimit ||
    metadata.ContentType !== file.contentType ||
    !metadata.ETag
  )
    throw new AdmissionError(
      "The uploaded file differs from the requested file.",
    );
  const response = await client.send(
    new GetObjectCommand({ Bucket, Key, IfMatch: metadata.ETag }),
    { abortSignal: AbortSignal.timeout(12000) },
  );
  if (response.ContentLength !== file.bytes || !response.Body)
    throw new AdmissionError("The uploaded file could not be read.");
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = response.Body.transformToWebStream().getReader();
  try {
    for (
      let next = await reader.read();
      !next.done;
      next = await reader.read()
    ) {
      total += next.value.byteLength;
      if (total > file.bytes || total > scanLimit) {
        await reader.cancel();
        throw new AdmissionError("The uploaded file exceeds its size limit.");
      }
      chunks.push(next.value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = Buffer.concat(chunks);
  const header = bytes.subarray(0, 5).toString("hex");
  const matches: Record<string, () => boolean> = {
    "application/pdf": () => header.startsWith("255044462d"),
    "application/zip": () =>
      ["504b0304", "504b0506", "504b0708"].some((magic) =>
        header.startsWith(magic),
      ),
    "image/png": () =>
      bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a",
    "image/jpeg": () =>
      header.startsWith("ffd8ff") &&
      bytes.subarray(-2).toString("hex") === "ffd9",
    "text/markdown": () => {
      try {
        return !new TextDecoder("utf-8", { fatal: true })
          .decode(bytes)
          .includes("\0");
      } catch {
        return false;
      }
    },
  };
  if (bytes.length !== file.bytes || !matches[file.contentType]?.())
    throw new AdmissionError(
      "The uploaded content does not match its file format.",
    );
  return { status: await scanResume(bytes), bytes };
}
export async function promoteClean(
  client: S3Client,
  Bucket: string,
  file: PrivateFile,
  bytes: Uint8Array,
) {
  await client.send(
    new PutObjectCommand({
      Bucket,
      Key: "clean/" + file.objectKey,
      Body: bytes,
      ContentType: file.contentType,
      ContentDisposition: "attachment",
    }),
    { abortSignal: AbortSignal.timeout(12000) },
  );
}
export function signCleanDownload(
  client: S3Client,
  Bucket: string,
  file: PrivateFile,
) {
  const names: Record<string, string> = {
    "application/zip": "submission.zip",
    "application/pdf": "document.pdf",
    "image/png": "screenshot.png",
    "image/jpeg": "screenshot.jpg",
    "text/markdown": "README.md",
  };
  const label = names[file.contentType] ?? "attachment";
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket,
      Key: "clean/" + file.objectKey,
      ResponseContentDisposition: `attachment; filename=${label}`,
      ResponseContentType: "application/octet-stream",
    }),
    { expiresIn: 60 },
  );
}
