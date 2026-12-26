import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import type { GradmyTransaction } from "@/db/runtime";
import {
  announcementAttachments,
  announcementRecipients,
  announcements,
} from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { AdmissionError } from "@/modules/admissions/rules";
import { adminChange } from "@/modules/admissions/service";
import { staffChange } from "@/modules/daily/scope";
import { connectObjectStorage } from "@/modules/files/neon-storage";
import {
  promoteClean,
  scanLimit,
  scanQuarantine,
  signCleanDownload,
  signQuarantine,
} from "@/modules/files/private-work";

export const runtime = "nodejs";
const input = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("upload"),
    scope: z.object({ announcementId: z.uuid() }),
    name: z
      .string()
      .trim()
      .max(150)
      .regex(/^[^/\\\x00-\x1f]+\.pdf$/i),
    bytes: z.number().int().min(5).max(scanLimit),
  }),
  z.object({ operation: z.literal("scan"), documentId: z.uuid() }),
  z.object({ operation: z.literal("download"), documentId: z.uuid() }),
]);
export async function POST(request: Request) {
  if (request.headers.get("origin") !== appOrigin())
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
  const result = input.safeParse(await request.json().catch(() => null));
  if (!result.success)
    return Response.json(
      { error: "Choose a PDF up to 10 MB." },
      { status: 400 },
    );
  const action = result.data,
    db = getDb(),
    storage = connectObjectStorage(),
    Bucket = storage.buckets.documents;
  const admin = actor.roles.includes("admin");
  try {
    const [attachment] =
      action.operation !== "upload"
        ? await db
            .select()
            .from(announcementAttachments)
            .where(eq(announcementAttachments.id, action.documentId))
        : [];
    const announcementId =
      action.operation === "upload"
        ? action.scope.announcementId
        : attachment?.announcementId;
    if (!announcementId) throw new AdmissionError("Attachment unavailable.");
    const [item] = await db
      .select()
      .from(announcements)
      .where(eq(announcements.id, announcementId));
    if (!item || item.archivedAt)
      throw new AdmissionError("Announcement unavailable.");
    if (action.operation === "download") {
      const [recipient] = await db
        .select({ id: announcementRecipients.userId })
        .from(announcementRecipients)
        .where(
          and(
            eq(announcementRecipients.announcementId, announcementId),
            eq(announcementRecipients.userId, actor.id),
          ),
        );
      if (attachment?.status !== "clean" || !item.publishedAt || !recipient)
        throw new AdmissionError("Attachment unavailable.");
      return Response.json({
        url: await signCleanDownload(storage.client, Bucket, attachment),
      });
    }
    const change = <T>(run: (tx: GradmyTransaction) => Promise<T>) => {
      const safe = async (tx: GradmyTransaction) => {
        const [latest] = await tx
          .select()
          .from(announcements)
          .where(eq(announcements.id, announcementId));
        if (
          !latest?.draft ||
          latest.archivedAt ||
          latest.publishedAt ||
          (!admin && latest.authorId !== actor.id)
        )
          throw new AdmissionError(
            "Choose a draft announcement you can manage.",
          );
        return run(tx);
      };
      if (admin) return adminChange(db, actor.id, safe);
      if (item.batchId) return staffChange(db, actor.id, item.batchId, safe);
      throw new AdmissionError("Attachment unavailable.");
    };
    if (action.operation === "upload") {
      const file = await change(async (tx) => {
        const [count] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(announcementAttachments)
          .where(eq(announcementAttachments.announcementId, announcementId));
        if (count.count >= 10)
          throw new AdmissionError(
            "This announcement has reached its attachment limit.",
          );
        const [file] = await tx
          .insert(announcementAttachments)
          .values({
            announcementId,
            objectKey: "announcements/" + announcementId + "/" + randomUUID(),
            fileName: action.name,
            bytes: action.bytes,
            expiresAt: new Date(Date.now() + 600000),
          })
          .returning();
        return file;
      });
      return Response.json({
        id: file.id,
        url: await signQuarantine(storage.client, Bucket, file),
        contentType: file.contentType,
      });
    }
    if (
      !attachment ||
      attachment.status === "rejected" ||
      attachment.expiresAt <= new Date()
    )
      throw new AdmissionError("Start another upload.");
    await change(async () => undefined);
    if (attachment.status === "clean")
      return Response.json({ status: "clean" });
    const scanned = await scanQuarantine(storage.client, Bucket, attachment);
    const status = await change(async (tx) => {
      const [record] = await tx
        .select()
        .from(announcementAttachments)
        .where(eq(announcementAttachments.id, attachment.id));
      if (record.status !== "pending") return record.status;
      if (record.expiresAt <= new Date())
        throw new AdmissionError("Start another upload.");
      if (scanned.status === "clean")
        await promoteClean(storage.client, Bucket, attachment, scanned.bytes);
      await tx
        .update(announcementAttachments)
        .set({ status: scanned.status })
        .where(eq(announcementAttachments.id, attachment.id));
      return scanned.status;
    });
    return Response.json({ status });
  } catch (error) {
    if (!(error instanceof AdmissionError))
      console.error(
        "Announcement attachment operation failed.",
        error instanceof Error ? error.name : "UnknownError",
      );
    return Response.json(
      {
        error:
          error instanceof AdmissionError
            ? error.message
            : "The file service could not finish this request.",
      },
      { status: 400 },
    );
  } finally {
    storage.client.destroy();
  }
}
