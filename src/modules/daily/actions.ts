"use server";
import { revalidatePath } from "next/cache";
import { attendancePolicyForm } from "./policy-form";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireIdentity } from "@/modules/auth/server";
import type { Result } from "@/modules/admissions/actions";
import { AdmissionError, id, day } from "@/modules/admissions/rules";
import {
  checkInOrOut,
  decideAttendance,
  markAttendance,
  requestAttendance,
  saveAttendancePolicy,
} from "./attendance";
import {
  completeLesson,
  newDraft,
  publishCurriculum,
  saveLesson,
} from "./learning";
import { configureAssignment, saveAttempt, saveReview } from "./assignments";

const text = (length: number) => z.string().trim().min(1).max(length);
const optionalText = (length: number) => z.string().trim().max(length);
const optionId = z.union([id, z.literal("")]);
const safeUrl = z.union([
  z.literal(""),
  z.url({ protocol: /^https?$/ }).max(2000),
]);
const int = (min: number, max: number) =>
  z.coerce.number().int().min(min).max(max);
const instant = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .transform((x) => new Date(x + "Z"))
  .refine((x) => Number.isFinite(x.getTime()), "Choose a UTC date and time.");

function errorResult(error: unknown): Result {
  if (error instanceof AdmissionError || error instanceof z.ZodError)
    return {
      success: false,
      message:
        error instanceof z.ZodError
          ? error.issues
              .map((issue) => issue.path.join(" ") + ": " + issue.message)
              .slice(0, 3)
              .join(". ")
          : error.message,
    };
  console.error("A daily workspace action failed.");
  return {
    success: false,
    message: "The change could not be saved. Try again.",
  };
}
function refresh() {
  for (const path of ["/intern", "/mentor", "/admin", "/notifications"])
    revalidatePath(path, "layout");
}
export async function dailyIntern(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity();
  const f = Object.fromEntries(form),
    db = getDb();
  try {
    let message = "Saved.";
    switch (f.intent) {
      case "checkin":
      case "checkout":
        message = await checkInOrOut(
          db,
          actor.id,
          id.parse(f.enrollment),
          f.intent === "checkout",
        );
        break;
      case "lesson":
        await completeLesson(
          db,
          actor.id,
          id.parse(f.enrollment),
          id.parse(f.lesson),
        );
        message = "Lesson marked complete.";
        break;
      case "attendance-request": {
        const data = z
          .object({
            kind: z.enum(["leave", "correction"]),
            start: day,
            end: z.union([day, z.literal("")]),
            reason: text(2000),
          })
          .parse(f);
        await requestAttendance(
          db,
          actor.id,
          id.parse(f.enrollment),
          data.kind,
          data.start,
          data.end || data.start,
          data.reason,
        );
        message = "Request sent for review.";
        break;
      }
      case "attempt":
        await saveAttempt(
          db,
          actor.id,
          id.parse(f.allocation),
          optionalText(12000).parse(f.body ?? ""),
          f.submit === "on",
        );
        message = f.submit === "on" ? "Assignment submitted." : "Draft saved.";
        break;
      default:
        throw new AdmissionError("Choose a supported action.");
    }
    refresh();
    return { success: true, message };
  } catch (error) {
    return errorResult(error);
  }
}

export async function dailyStaff(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity();
  const f = Object.fromEntries(form),
    db = getDb();
  let next: string | undefined;
  try {
    const batch = optionId.optional().parse(f.batchId) || undefined;
    switch (f.intent) {
      case "attendance-policy": {
        const { batchId, input } = attendancePolicyForm(form);
        await saveAttendancePolicy(db, actor.id, batchId, input);
        break;
      }
      case "mark": {
        const data = z
          .object({
            date: day,
            status: z.enum(["present", "late", "pending", "absent", "leave"]),
            reason: text(1000),
          })
          .parse(f);
        await markAttendance(
          db,
          actor.id,
          id.parse(batch),
          z.array(id).min(1).max(100).parse(form.getAll("enrollment")),
          data.date,
          data.status,
          data.reason,
        );
        break;
      }
      case "review-attendance": {
        const data = z
          .object({
            requestId: id,
            resolution: z.enum(["approved", "rejected"]),
            reason: text(1000),
            status: z.enum(["present", "late", "absent"]),
          })
          .parse(f);
        await decideAttendance(
          db,
          actor.id,
          id.parse(batch),
          data.requestId,
          data.resolution === "approved",
          data.reason,
          data.status,
        );
        break;
      }
      case "draft-curriculum":
        await newDraft(
          db,
          actor.id,
          id.parse(f.courseId),
          batch,
          optionId.optional().parse(f.sourceId) || undefined,
        );
        break;
      case "publish-curriculum":
        await publishCurriculum(
          db,
          actor.id,
          id.parse(f.versionId),
          text(6000).parse(f.overview),
        );
        break;
      case "lesson": {
        const data = z
          .object({
            week: int(1, 999),
            day: int(1, 999),
            position: int(1, 10000),
            releaseDay: int(0, 3650),
            module: text(150),
            title: text(160),
            objectives: text(6000),
            body: text(20000),
            resourceUrl: safeUrl,
          })
          .parse(f);
        await saveLesson(
          db,
          actor.id,
          id.parse(f.versionId),
          {
            ...data,
            resourceUrl: data.resourceUrl || null,
            required: f.required === "on",
          },
          optionId.optional().parse(f.lessonId) || undefined,
          batch,
        );
        break;
      }
      case "remove-lesson":
        await saveLesson(
          db,
          actor.id,
          id.parse(f.versionId),
          null,
          id.parse(f.lessonId),
          batch,
        );
        break;
      case "assignment": {
        const mode = z.enum(["draft", "published", "archived"]).parse(f.mode);
        const data = z
          .object({
            batchId: id,
            title: text(180),
            instructions: text(12000),
            difficulty: z.enum(["beginner", "intermediate", "advanced"]),
            lessonId: optionId,
            referenceUrl: safeUrl,
            rubric: text(6000),
            maxMarks: int(1, 10000),
            deliverable: z.enum(["text", "link", "file"]),
            opensAt: instant,
            dueAt: instant,
            attemptLimit: int(1, 10),
          })
          .parse(f);
        const saved = await configureAssignment(
          db,
          actor.id,
          {
            ...data,
            lessonId: data.lessonId || null,
            referenceUrl: data.referenceUrl || null,
            allowLate: f.allowLate === "on",
          },
          mode,
          z.array(id).max(1000).parse(form.getAll("enrollment")),
          optionId.optional().parse(f.assignmentId) || undefined,
        );
        next = `/${actor.roles.includes("admin") ? "admin" : "mentor"}/assignments/${saved}`;
        break;
      }
      case "review": {
        const data = z
          .object({
            attemptId: id,
            marks: z.union([
              z.literal("").transform(() => null),
              int(0, 10000),
            ]),
            feedback: optionalText(6000),
            privateNote: optionalText(4000),
            newDeadline: z.union([
              z.literal("").transform(() => null),
              instant,
            ]),
            outcome: z.enum(["accepted", "revision"]),
          })
          .parse(f);
        if (f.publish === "on" && !data.feedback)
          throw new AdmissionError(
            "Enter feedback before publishing a result.",
          );
        if (
          f.publish === "on" &&
          data.outcome === "accepted" &&
          data.marks === null
        )
          throw new AdmissionError(
            "Enter marks before publishing an accepted result.",
          );
        await saveReview(db, actor.id, id.parse(batch), data.attemptId, {
          ...data,
          revision: data.outcome === "revision",
          publish: f.publish === "on",
        });
        break;
      }
      default:
        throw new AdmissionError("Choose a supported action.");
    }
    if (
      f.intent === "draft-curriculum" ||
      f.intent === "lesson" ||
      f.intent === "remove-lesson"
    ) {
      revalidatePath("/admin/courses/[id]/curriculum", "page");
      revalidatePath("/mentor/batches/[id]/curriculum", "page");
    } else {
      refresh();
    }
  } catch (error) {
    return errorResult(error);
  }
  if (next) redirect(next);
  return { success: true, message: "Saved." };
}
