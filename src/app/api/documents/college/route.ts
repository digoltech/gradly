import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { collegeDocuments } from "@/db/schema";
import { appOrigin } from "@/lib/env";
import { getIdentity } from "@/modules/auth/server";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  audit,
} from "@/modules/admissions/service";
import { ownedEnrollment, type DailyDb } from "@/modules/daily/scope";
import { connectObjectStorage } from "@/modules/files/neon-storage";
import {
  promoteClean,
  scanLimit,
  scanQuarantine,
  signCleanDownload,
  signQuarantine,
} from "@/modules/files/private-work";
import { ongoing } from "@/modules/closure/performance";

export const runtime = "nodejs";
const input = z.discriminatedUnion("operation", [
  z.object({
    operation: z.literal("upload"),
    scope: z.object({ collegeEnrollmentId: z.uuid() }),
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
      { error: "Choose a college PDF up to 10 MB." },
      { status: 400 },
    );
  const action = result.data,
    db = getDb(),
    storage = connectObjectStorage(),
    Bucket = storage.buckets.documents;
  const requireWritable = async (database: DailyDb, enrollment: string) => {
    const { enrollment: row } = await ownedEnrollment(
      database,
      actor.id,
      enrollment,
    );
    if (!ongoing(row.state))
      throw new AdmissionError(
        "This enrollment is closed for document uploads.",
      );
  };
  try {
    if (action.operation === "upload") {
      const enrollmentId = action.scope.collegeEnrollmentId;
      const file = await applicantChange(db, actor.id, async (tx) => {
        await requireWritable(tx, enrollmentId);
        const [count] = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(collegeDocuments)
          .where(eq(collegeDocuments.enrollmentId, enrollmentId));
        if (count.count >= 20)
          throw new AdmissionError(
            "This enrollment has reached its college document limit.",
          );
        const [row] = await tx
          .insert(collegeDocuments)
          .values({
            enrollmentId,
            objectKey: "college/" + enrollmentId + "/" + randomUUID(),
            fileName: action.name,
            bytes: action.bytes,
            expiresAt: new Date(Date.now() + 600000),
          })
          .returning();
        return row;
      });
      return Response.json({
        id: file.id,
        url: await signQuarantine(storage.client, Bucket, file),
        contentType: file.contentType,
      });
    }
    const [file] = await db
      .select()
      .from(collegeDocuments)
      .where(eq(collegeDocuments.id, action.documentId));
    if (!file) throw new AdmissionError("College document unavailable.");
    if (action.operation === "download") {
      if (file.status !== "clean")
        throw new AdmissionError("College document unavailable.");
      if (actor.roles.includes("admin"))
        await adminChange(db, actor.id, (tx) =>
          audit(
            tx,
            actor.id,
            "college_document.download_authorized",
            "college_document",
            file.id,
          ),
        );
      else await ownedEnrollment(db, actor.id, file.enrollmentId);
      return Response.json({
        url: await signCleanDownload(storage.client, Bucket, file),
      });
    }
    await requireWritable(db, file.enrollmentId);
    if (file.status === "clean") return Response.json({ status: "clean" });
    if (file.status === "rejected" || file.expiresAt <= new Date())
      throw new AdmissionError("Start another upload.");
    const scanned = await scanQuarantine(storage.client, Bucket, file);
    const status = await applicantChange(db, actor.id, async (tx) => {
      await requireWritable(tx, file.enrollmentId);
      const [current] = await tx
        .select()
        .from(collegeDocuments)
        .where(eq(collegeDocuments.id, file.id));
      if (current.status !== "pending") return current.status;
      if (current.expiresAt <= new Date())
        throw new AdmissionError("Start another upload.");
      if (scanned.status === "clean")
        await promoteClean(storage.client, Bucket, file, scanned.bytes);
      await tx
        .update(collegeDocuments)
        .set({ status: scanned.status })
        .where(eq(collegeDocuments.id, file.id));
      return scanned.status;
    });
    return Response.json({ status });
  } catch (error) {
    if (!(error instanceof AdmissionError))
      console.error(
        "College document operation failed.",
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
