import { randomUUID } from "node:crypto";
import {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { admissionDocuments, applications } from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { isEditable, AdmissionError } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  applicationOwned,
  audit,
} from "@/modules/admissions/service";
import { connectObjectStorage } from "@/modules/files/neon-storage";
import { scanResume } from "@/modules/files/scan";

export const runtime = "nodejs";
const limit = 10 * 1024 * 1024;
const input = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("upload"),
    applicationId: z.uuid(),
    name: z
      .string()
      .trim()
      .max(150)
      .regex(/^[^/\\\x00-\x1f]+\.pdf$/i),
    bytes: z.number().int().min(5).max(limit),
  }),
  z.object({ operation: z.literal("scan"), documentId: z.uuid() }),
  z.object({ operation: z.literal("download"), documentId: z.uuid() }),
]);

export async function POST(req: Request) {
  if (req.headers.get("origin") !== appOrigin())
    return Response.json(
      { error: "Request origin is invalid." },
      { status: 403 },
    );
  const actor = await getIdentity();
  if (!actor?.emailVerified)
    return Response.json(
      { error: "Sign in with a verified account." },
      { status: 401 },
    );
  const parsed = input.safeParse(await req.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Check the resume details." },
      { status: 400 },
    );
  const action = parsed.data;
  const db = getDb();
  const storage = connectObjectStorage();
  const Bucket = storage.buckets.documents;
  try {
    if (action.operation === "upload") {
      const doc = await applicantChange(db, actor.id, async (tx) => {
        const app = await applicationOwned(tx, actor.id, action.applicationId);
        if (!isEditable(app.status) || app.step !== 5)
          throw new AdmissionError(
            "This application is not ready for documents.",
          );
        const [count] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(admissionDocuments)
          .where(eq(admissionDocuments.applicationId, app.id));
        if (count.count >= 20)
          throw new AdmissionError(
            "This application has reached its upload limit.",
          );
        const [row] = await tx
          .insert(admissionDocuments)
          .values({
            applicationId: app.id,
            objectKey: `admissions/${app.id}/${randomUUID()}`,
            fileName: action.name,
            bytes: action.bytes,
            expiresAt: new Date(Date.now() + 10 * 60000),
          })
          .returning();
        return row;
      });
      const url = await getSignedUrl(
        storage.client,
        new PutObjectCommand({
          Bucket,
          Key: `quarantine/${doc.objectKey}`,
          ContentType: "application/pdf",
          ContentLength: doc.bytes,
        }),
        {
          expiresIn: 300,
          signableHeaders: new Set(["content-type", "content-length"]),
        },
      );
      return Response.json({ url, id: doc.id });
    }
    const [record] = await db
      .select({ doc: admissionDocuments, app: applications })
      .from(admissionDocuments)
      .innerJoin(
        applications,
        eq(applications.id, admissionDocuments.applicationId),
      )
      .where(eq(admissionDocuments.id, action.documentId));
    if (
      !record ||
      (record.app.userId !== actor.id &&
        (!actor.roles.includes("admin") || action.operation !== "download"))
    )
      return Response.json({ error: "Document unavailable." }, { status: 404 });
    const { doc, app } = record;
    if (action.operation === "download") {
      if (doc.status !== "clean")
        throw new AdmissionError("This document is awaiting a clean scan.");
      if (app.userId !== actor.id)
        await adminChange(db, actor.id, (tx) =>
          audit(
            tx,
            actor.id,
            "document.download_authorized",
            "admission_document",
            doc.id,
          ),
        );
      const url = await getSignedUrl(
        storage.client,
        new GetObjectCommand({
          Bucket,
          Key: `clean/${doc.objectKey}`,
          ResponseContentDisposition: "attachment; filename=resume.pdf",
          ResponseContentType: "application/octet-stream",
        }),
        { expiresIn: 60 },
      );
      return Response.json({ url });
    }
    if (!isEditable(app.status))
      throw new AdmissionError("This application is read-only.");
    if (doc.status === "clean") return Response.json({ status: "clean" });
    if (doc.status === "rejected" || doc.expiresAt < new Date())
      throw new AdmissionError("Start a new upload for this resume.");
    const Key = `quarantine/${doc.objectKey}`;
    const meta = await storage.client.send(
      new HeadObjectCommand({ Bucket, Key }),
      { abortSignal: AbortSignal.timeout(8000) },
    );
    if (
      meta.ContentLength !== doc.bytes ||
      meta.ContentType !== "application/pdf" ||
      !meta.ETag
    )
      throw new AdmissionError("File does not match the approved upload.");
    const file = await storage.client.send(
      new GetObjectCommand({ Bucket, Key, IfMatch: meta.ETag }),
      { abortSignal: AbortSignal.timeout(12000) },
    );
    const bytes = await file.Body?.transformToByteArray();
    if (
      !bytes ||
      bytes.byteLength !== doc.bytes ||
      new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-"
    )
      throw new AdmissionError("Choose a valid PDF.");
    const result = await scanResume(bytes);
    await applicantChange(db, actor.id, async (tx) => {
      const current = await applicationOwned(tx, actor.id, app.id);
      if (!isEditable(current.status))
        throw new AdmissionError("This application is read-only.");
      const [latest] = await tx
        .select()
        .from(admissionDocuments)
        .where(eq(admissionDocuments.id, doc.id));
      if (latest.status !== "pending") return;
      if (result === "clean")
        await storage.client.send(
          new PutObjectCommand({
            Bucket,
            Key: `clean/${doc.objectKey}`,
            Body: bytes,
            ContentType: "application/pdf",
            ContentDisposition: "attachment",
          }),
          { abortSignal: AbortSignal.timeout(12000) },
        );
      await tx
        .update(admissionDocuments)
        .set({ status: result })
        .where(eq(admissionDocuments.id, doc.id));
    });
    return Response.json({ status: result });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof AdmissionError
            ? error.message
            : "The document service could not complete the request. Check the upload and try again.",
      },
      { status: 400 },
    );
  } finally {
    storage.client.destroy();
  }
}
