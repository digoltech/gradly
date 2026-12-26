import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  allocations,
  assignmentAttempts,
  assignments,
  assignmentUploads,
  enrollments,
  internProfiles,
} from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { AdmissionError } from "@/modules/admissions/rules";
import { applicantChange } from "@/modules/admissions/service";
import { ownAllocation } from "@/modules/daily/assignments";
import { canManageBatch } from "@/modules/daily/scope";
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
    allocationId: z.uuid(),
    name: z
      .string()
      .trim()
      .max(150)
      .regex(/^[^/\\\x00-\x1f]+\.(pdf|zip)$/i),
    bytes: z.number().int().min(5).max(scanLimit),
  }),
  z.object({ operation: z.literal("scan"), documentId: z.uuid() }),
  z.object({ operation: z.literal("download"), documentId: z.uuid() }),
]);
type Scope = {
  allocation: typeof allocations.$inferSelect;
  assignment: typeof assignments.$inferSelect;
};
function checkUpload({ allocation, assignment }: Scope, now: Date) {
  if (
    assignment.deliverable !== "file" ||
    !["assigned", "draft", "revision"].includes(allocation.status) ||
    (!assignment.allowLate &&
      now > (allocation.revisionDueAt ?? assignment.dueAt))
  )
    throw new AdmissionError("This assignment cannot accept another upload.");
}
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
      { error: "Choose a PDF or ZIP up to 10 MB." },
      { status: 400 },
    );
  const action = result.data;
  const db = getDb(),
    storage = connectObjectStorage(),
    Bucket = storage.buckets.projects;
  try {
    if (action.operation === "upload") {
      const doc = await applicantChange(db, actor.id, async (tx) => {
        const now = new Date();
        const scope = await ownAllocation(
          tx,
          actor.id,
          action.allocationId,
          now,
        );
        checkUpload(scope, now);
        const [quota] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(assignmentUploads)
          .where(eq(assignmentUploads.allocationId, action.allocationId));
        if (quota.count >= 100)
          throw new AdmissionError(
            "This assignment has reached its upload limit.",
          );
        const [row] = await tx
          .insert(assignmentUploads)
          .values({
            allocationId: action.allocationId,
            objectKey: `assignments/${action.allocationId}/${randomUUID()}`,
            fileName: action.name,
            contentType: action.name.toLowerCase().endsWith(".zip")
              ? "application/zip"
              : "application/pdf",
            bytes: action.bytes,
            expiresAt: new Date(Date.now() + 600000),
          })
          .returning();
        return row;
      });
      return Response.json({
        id: doc.id,
        url: await signQuarantine(storage.client, Bucket, doc),
        contentType: doc.contentType,
      });
    }
    const [row] = await db
      .select({
        doc: assignmentUploads,
        author: internProfiles.userId,
        assignment: assignments,
      })
      .from(assignmentUploads)
      .innerJoin(
        allocations,
        eq(allocations.id, assignmentUploads.allocationId),
      )
      .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
      .innerJoin(enrollments, eq(enrollments.id, allocations.enrollmentId))
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .where(eq(assignmentUploads.id, action.documentId));
    if (!row) throw new AdmissionError("Document unavailable.");
    const { doc } = row;
    if (action.operation === "download") {
      if (row.author !== actor.id) {
        await canManageBatch(db, actor.id, row.assignment.batchId);
        const [attempt] = await db
          .select({ id: assignmentAttempts.id })
          .from(assignmentAttempts)
          .where(eq(assignmentAttempts.uploadId, doc.id));
        if (!attempt)
          throw new AdmissionError(
            "This document is outside the review queue.",
          );
      }
      if (doc.status !== "clean")
        throw new AdmissionError("Download requires a clean scan.");
      return Response.json({
        url: await signCleanDownload(storage.client, Bucket, doc),
      });
    }
    if (row.author !== actor.id)
      throw new AdmissionError("Document unavailable.");
    if (doc.status === "clean") return Response.json({ status: "clean" });
    if (doc.status === "rejected" || doc.expiresAt <= new Date())
      throw new AdmissionError("Start another upload.");
    const scanned = await scanQuarantine(storage.client, Bucket, doc);
    const status = await applicantChange(db, actor.id, async (tx) => {
      const now = new Date();
      checkUpload(
        await ownAllocation(tx, actor.id, doc.allocationId, now),
        now,
      );
      const [latest] = await tx
        .select()
        .from(assignmentUploads)
        .where(
          and(
            eq(assignmentUploads.id, doc.id),
            eq(assignmentUploads.allocationId, doc.allocationId),
          ),
        );
      if (latest.status !== "pending") return latest.status;
      if (scanned.status === "clean")
        await promoteClean(storage.client, Bucket, doc, scanned.bytes);
      await tx
        .update(assignmentUploads)
        .set({ status: scanned.status })
        .where(eq(assignmentUploads.id, doc.id));
      return scanned.status;
    });
    return Response.json({ status });
  } catch (error) {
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
