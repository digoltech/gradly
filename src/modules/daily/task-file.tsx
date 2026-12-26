"use client";
import { UploadSimpleIcon } from "@phosphor-icons/react/dist/ssr/UploadSimple";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type WorkScope =
  | { projectId: string }
  | { attemptId: string }
  | { announcementId: string }
  | { collegeEnrollmentId: string };
type FileScope =
  | { allocationId: string }
  | { lessonId: string; batchId?: string }
  | { lessonId: string; enrollmentId: string }
  | WorkScope;
const endpoint = (scope: FileScope) =>
  "lessonId" in scope
    ? "/api/daily/lesson-resource"
    : "announcementId" in scope
      ? "/api/announcements/attachments"
      : "collegeEnrollmentId" in scope
        ? "/api/documents/college"
        : "projectId" in scope || "attemptId" in scope
          ? "/api/work/files"
          : "/api/daily/submission";

async function request(
  path: string,
  data: Record<string, string | number | WorkScope | undefined>,
) {
  const response = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const json = await response.json();
  if (!response.ok) throw new Error(json.error || "File operation failed.");
  return json as {
    id?: string;
    contentType?: string;
    url?: string;
    status?: string;
  };
}
export function TaskUpload({
  allocationId,
  pendingId,
}: {
  allocationId: string;
  pendingId?: string;
}) {
  return <PrivateUpload scope={{ allocationId }} pendingId={pendingId} />;
}

export function PrivateUpload({
  scope,
  pendingId,
}: {
  scope: Exclude<FileScope, { enrollmentId: string }>;
  pendingId?: string;
}) {
  const router = useRouter();
  const field = useId();
  const path = endpoint(scope);
  const projectUpload = "projectId" in scope;
  const [file, setFile] = useState<File>();
  const [pending, setPending] = useState(pendingId);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(upload: boolean) {
    setBusy(true);
    setMessage(upload ? "Uploading…" : "Scanning…");
    try {
      let doc = pending;
      if (upload && file) {
        const payload =
          "projectId" in scope ||
          "attemptId" in scope ||
          "announcementId" in scope ||
          "collegeEnrollmentId" in scope
            ? { scope }
            : scope;
        const signed = await request(path, {
          operation: "upload",
          ...payload,
          name: file.name,
          bytes: file.size,
        });
        if (!signed.id || !signed.url || !signed.contentType)
          throw new Error("Could not create an upload.");
        const response = await fetch(signed.url, {
          method: "PUT",
          headers: { "Content-Type": signed.contentType },
          body: file,
        });
        if (!response.ok)
          throw new Error("The upload failed. Start a fresh upload.");
        doc = signed.id;
        setPending(doc);
      }
      if (!doc) throw new Error("Choose a file first.");
      setMessage("Scanning…");
      const result = await request(path, {
        operation: "scan",
        ...scope,
        documentId: doc,
      });
      setMessage(
        result.status === "clean"
          ? "lessonId" in scope
            ? "Scan passed. Resource attached."
            : "Scan passed. The file is ready to attach."
          : "The file did not pass screening.",
      );
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "File operation failed.",
      );
    } finally {
      setBusy(false);
    }
  }
  const hint = projectUpload
    ? "PDF, ZIP, PNG, JPEG or Markdown, up to 10 MB"
    : "announcementId" in scope || "collegeEnrollmentId" in scope
      ? "PDF, up to 10 MB"
      : "PDF or ZIP, up to 10 MB";
  return (
    <section className="upload-box" aria-label="File upload">
      <label htmlFor={field} className="file-drop">
        <UploadSimpleIcon
          size={24}
          aria-hidden="true"
          className="shrink-0 text-primary"
        />
        <span className="grid min-w-0 gap-0.5">
          <span className="truncate font-semibold">
            {file ? file.name : "Drop a file or browse"}
          </span>
          <span className="text-xs text-muted-foreground" id={`${field}-hint`}>
            {hint}
          </span>
        </span>
        <input
          id={field}
          aria-describedby={`${field}-hint`}
          className="file-drop-input"
          type="file"
          accept={
            projectUpload
              ? ".pdf,.zip,.png,.jpg,.jpeg,.md"
              : "announcementId" in scope || "collegeEnrollmentId" in scope
                ? ".pdf"
                : ".pdf,.zip"
          }
          onChange={(e) => setFile(e.target.files?.[0])}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={busy || !file}
          variant="secondary"
          onClick={() => void submit(true)}
        >
          {busy ? "Working…" : "Upload and scan"}
        </Button>
        {pending && (
          <Button
            disabled={busy}
            variant="outline"
            onClick={() => void submit(false)}
          >
            Retry scan
          </Button>
        )}
      </div>
      <p
        role="status"
        aria-live="polite"
        className="text-sm font-medium empty:hidden"
      >
        {message}
      </p>
    </section>
  );
}
type DownloadTarget =
  | { documentId: string }
  | { lessonId: string; enrollmentId: string }
  | { workFileId: string }
  | { announcementFileId: string }
  | { collegeFileId: string };
export function TaskDownload({
  label,
  ...props
}: DownloadTarget & { label?: string }) {
  const [message, setMessage] = useState("");
  const isLesson = "lessonId" in props;
  return (
    <>
      <Button
        variant="outline"
        onClick={async () => {
          try {
            const work = "workFileId" in props;
            const announcement = "announcementFileId" in props;
            const college = "collegeFileId" in props;
            const path = college
              ? "/api/documents/college"
              : announcement
                ? "/api/announcements/attachments"
                : work
                  ? "/api/work/files"
                  : "lessonId" in props
                    ? endpoint(props)
                    : "/api/daily/submission";
            const result = await request(path, {
              operation: "download",
              ...(college
                ? { documentId: props.collegeFileId }
                : announcement
                  ? { documentId: props.announcementFileId }
                  : work
                    ? { documentId: props.workFileId }
                    : props),
            });
            if (result.url) window.location.assign(result.url);
          } catch {
            setMessage("Download is unavailable.");
          }
        }}
      >
        {label ??
          (isLesson ? "Download lesson resource" : "Download submission")}
      </Button>
      {message && <p role="alert">{message}</p>}
    </>
  );
}
