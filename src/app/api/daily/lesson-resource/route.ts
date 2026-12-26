import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import type { GradmyTransaction } from "@/db/runtime";
import { curriculumVersions, lessonResources, lessons } from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { AdmissionError } from "@/modules/admissions/rules";
import { adminChange, audit } from "@/modules/admissions/service";
import { readLearning } from "@/modules/daily/learning";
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
const staffScope = { lessonId: z.uuid(), batchId: z.uuid().optional() };
const input = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("upload"),
    ...staffScope,
    name: z
      .string()
      .trim()
      .max(150)
      .regex(/^[^/\\\x00-\x1f]+\.(pdf|zip)$/i),
    bytes: z.number().int().min(5).max(scanLimit),
  }),
  z.object({
    operation: z.literal("scan"),
    ...staffScope,
    documentId: z.uuid(),
  }),
  z.object({
    operation: z.literal("download"),
    lessonId: z.uuid(),
    enrollmentId: z.uuid(),
  }),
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
      { error: "Choose a PDF or ZIP up to 10 MB." },
      { status: 400 },
    );
  const action = result.data;
  const db = getDb(),
    storage = connectObjectStorage(),
    Bucket = storage.buckets.documents;
  try {
    if (action.operation === "download") {
      const data = await readLearning(db, actor.id, action.enrollmentId);
      const lesson = data.lessons.find(
        (item) => item.id === action.lessonId && item.released,
      );
      if (!lesson?.resourceId)
        throw new AdmissionError("Lesson resource unavailable.");
      const [file] = await db
        .select()
        .from(lessonResources)
        .where(
          and(
            eq(lessonResources.id, lesson.resourceId),
            eq(lessonResources.status, "clean"),
          ),
        );
      if (!file) throw new AdmissionError("Lesson resource unavailable.");
      return Response.json({
        url: await signCleanDownload(storage.client, Bucket, file),
      });
    }

    const change = <T>(run: (tx: GradmyTransaction) => Promise<T>) => {
      const scopedRun = async (tx: GradmyTransaction, courseId?: string) => {
        const [version] = await tx
          .select({
            courseId: curriculumVersions.courseId,
            publishedAt: curriculumVersions.publishedAt,
          })
          .from(lessons)
          .innerJoin(
            curriculumVersions,
            eq(curriculumVersions.id, lessons.curriculumId),
          )
          .where(eq(lessons.id, action.lessonId));
        if (
          !version ||
          version.publishedAt ||
          (courseId && version.courseId !== courseId)
        )
          throw new AdmissionError("Choose a draft lesson in your course.");
        return run(tx);
      };
      return action.batchId
        ? staffChange(db, actor.id, action.batchId, (tx, batch) =>
            scopedRun(tx, batch.courseId),
          )
        : adminChange(db, actor.id, scopedRun);
    };

    if (action.operation === "upload") {
      const file = await change(async (tx) => {
        const [quota] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(lessonResources)
          .where(eq(lessonResources.draftLessonId, action.lessonId));
        if (quota.count >= 100)
          throw new AdmissionError("This lesson has reached its upload limit.");
        const [file] = await tx
          .insert(lessonResources)
          .values({
            uploadedBy: actor.id,
            draftLessonId: action.lessonId,
            objectKey: `lessons/${action.lessonId}/${randomUUID()}`,
            fileName: action.name,
            bytes: action.bytes,
            contentType: action.name.toLowerCase().endsWith(".zip")
              ? "application/zip"
              : "application/pdf",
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

    const owned = and(
      eq(lessonResources.id, action.documentId),
      eq(lessonResources.draftLessonId, action.lessonId),
      eq(lessonResources.uploadedBy, actor.id),
    );
    const file = await change(async (tx) => {
      const [file] = await tx.select().from(lessonResources).where(owned);
      if (
        !file ||
        file.status === "rejected" ||
        (file.status === "pending" && file.expiresAt <= new Date())
      )
        throw new AdmissionError("Start another upload.");
      return file;
    });
    if (file.status === "clean") return Response.json({ status: "clean" });
    const scanned = await scanQuarantine(storage.client, Bucket, file);
    const status = await change(async (tx) => {
      const [current] = await tx.select().from(lessonResources).where(owned);
      if (current.status !== "pending") return current.status;
      if (current.expiresAt <= new Date())
        throw new AdmissionError("Start another upload.");
      if (scanned.status === "clean") {
        await promoteClean(storage.client, Bucket, file, scanned.bytes);
        await tx
          .update(lessons)
          .set({ resourceId: file.id })
          .where(eq(lessons.id, action.lessonId));
        await audit(
          tx,
          actor.id,
          "curriculum.resource_attached",
          "lesson",
          action.lessonId,
        );
      }
      await tx
        .update(lessonResources)
        .set({ status: scanned.status })
        .where(owned);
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
