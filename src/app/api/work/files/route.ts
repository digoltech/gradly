import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  assessmentAllocations,
  assessmentAttempts,
  assessments,
  projectAttempts,
  projects,
  workFiles,
} from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { AdmissionError } from "@/modules/admissions/rules";
import { applicantChange } from "@/modules/admissions/service";
import { eligibleExam, examScope } from "@/modules/assessments/service";
import { canManageBatch, type DailyDb } from "@/modules/daily/scope";
import { connectObjectStorage } from "@/modules/files/neon-storage";
import {
  promoteClean,
  scanLimit,
  scanQuarantine,
  signCleanDownload,
  signQuarantine,
} from "@/modules/files/private-work";
import { projectScope, projectWritable } from "@/modules/projects/service";

export const runtime = "nodejs";
const scope = z.union([
  z.object({ projectId: z.uuid() }).strict(),
  z.object({ attemptId: z.uuid() }).strict(),
]);
const input = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("upload"),
    scope,
    name: z
      .string()
      .trim()
      .max(150)
      .regex(/^[^/\\\x00-\x1f]+\.(pdf|zip|png|jpe?g|md)$/i),
    bytes: z.number().int().min(5).max(scanLimit),
  }),
  z.object({ operation: z.literal("scan"), documentId: z.uuid() }),
  z.object({ operation: z.literal("download"), documentId: z.uuid() }),
]);
type File = typeof workFiles.$inferSelect;
type Scope = z.infer<typeof scope>;
const fileTypes: Record<string, string> = {
  pdf: "application/pdf",
  zip: "application/zip",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  md: "text/markdown",
};
const fileScope = (file: File): Scope =>
  file.projectId
    ? { projectId: file.projectId }
    : { attemptId: file.attemptId! };

async function allowWrite(db: DailyDb, actor: string, scope: Scope, now: Date) {
  if ("projectId" in scope) {
    if (!projectWritable(await projectScope(db, actor, scope.projectId), now))
      throw new AdmissionError("This project is closed for uploads.");
  } else {
    const [attempt] = await db
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.id, scope.attemptId));
    if (
      !attempt ||
      attempt.state !== "in_progress" ||
      attempt.deadline <= now ||
      !eligibleExam(await examScope(db, actor, attempt.allocationId), now)
    )
      throw new AdmissionError(
        "This assessment attempt is closed for uploads.",
      );
  }
}
async function allowRead(db: DailyDb, actor: string, file: File) {
  if (file.projectId) {
    try {
      await projectScope(db, actor, file.projectId);
      return;
    } catch (error) {
      if (!(error instanceof AdmissionError)) throw error;
    }
    const [row] = await db
      .select({ batchId: projects.batchId })
      .from(projectAttempts)
      .innerJoin(projects, eq(projects.id, projectAttempts.projectId))
      .where(
        and(
          eq(projectAttempts.projectId, file.projectId),
          sql`${projectAttempts.fileIds} @> ${JSON.stringify([file.id])}::jsonb`,
        ),
      );
    if (row) {
      await canManageBatch(db, actor, row.batchId);
      return;
    }
  } else if (file.attemptId) {
    const [row] = await db
      .select({ attempt: assessmentAttempts, batchId: assessments.batchId })
      .from(assessmentAttempts)
      .innerJoin(
        assessmentAllocations,
        eq(assessmentAllocations.id, assessmentAttempts.allocationId),
      )
      .innerJoin(
        assessments,
        eq(assessments.id, assessmentAllocations.assessmentId),
      )
      .where(eq(assessmentAttempts.id, file.attemptId));
    if (row) {
      try {
        await examScope(db, actor, row.attempt.allocationId);
        return;
      } catch (error) {
        if (!(error instanceof AdmissionError)) throw error;
      }
      if (
        row.attempt.state !== "in_progress" &&
        Object.values(row.attempt.answers).some((x) => x.fileId === file.id)
      ) {
        await canManageBatch(db, actor, row.batchId);
        return;
      }
    }
  }
  throw new AdmissionError("This file is outside your workspace.");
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
      { error: "Choose a supported file up to 10 MB." },
      { status: 400 },
    );
  const action = result.data;
  const db = getDb(),
    storage = connectObjectStorage(),
    Bucket = storage.buckets.projects;
  try {
    if (action.operation === "upload") {
      const extension = action.name.toLowerCase().split(".").at(-1)!;
      if (!("projectId" in action.scope) && !["pdf", "zip"].includes(extension))
        throw new AdmissionError("Choose a PDF or ZIP for assessments.");
      const file = await applicantChange(db, actor.id, async (tx) => {
        await allowWrite(tx, actor.id, action.scope, new Date());
        const scope = action.scope;
        const filter =
          "projectId" in scope
            ? eq(workFiles.projectId, scope.projectId)
            : eq(workFiles.attemptId, scope.attemptId);
        const [quota] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(workFiles)
          .where(filter);
        if (quota.count >= 100)
          throw new AdmissionError(
            "This workspace has reached its upload limit.",
          );
        const [file] = await tx
          .insert(workFiles)
          .values({
            ...action.scope,
            uploadedBy: actor.id,
            objectKey: `work/${"projectId" in scope ? scope.projectId : scope.attemptId}/${randomUUID()}`,
            fileName: action.name,
            contentType: fileTypes[extension],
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

    const [file] = await db
      .select()
      .from(workFiles)
      .where(eq(workFiles.id, action.documentId));
    if (!file) throw new AdmissionError("File unavailable.");
    if (action.operation === "download") {
      if (file.status !== "clean")
        throw new AdmissionError("Download requires a clean scan.");
      await allowRead(db, actor.id, file);
      return Response.json({
        url: await signCleanDownload(storage.client, Bucket, file),
      });
    }

    if (
      file.uploadedBy !== actor.id ||
      file.status === "rejected" ||
      file.expiresAt <= new Date()
    )
      throw new AdmissionError("Start another upload.");
    const context = fileScope(file);
    await allowWrite(db, actor.id, context, new Date());
    if (file.status === "clean") return Response.json({ status: "clean" });
    const scanned = await scanQuarantine(storage.client, Bucket, file);
    const status = await applicantChange(db, actor.id, async (tx) => {
      await allowWrite(tx, actor.id, context, new Date());
      const [latest] = await tx
        .select()
        .from(workFiles)
        .where(eq(workFiles.id, file.id));
      if (latest.status !== "pending") return latest.status;
      if (latest.expiresAt <= new Date())
        throw new AdmissionError("Start another upload.");
      if (scanned.status === "clean")
        await promoteClean(storage.client, Bucket, file, scanned.bytes);
      await tx
        .update(workFiles)
        .set({ status: scanned.status })
        .where(eq(workFiles.id, file.id));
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
