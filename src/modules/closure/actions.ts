"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import {
  closureDecision,
  hiringKind,
  recommendationKind,
  scoreCategories,
  type Weights,
} from "@/db/schema";
import { requireIdentity } from "@/modules/auth/server";
import { AdmissionError, day, id } from "@/modules/admissions/rules";
import type { Result } from "@/modules/admissions/actions";
import {
  actionError,
  field,
  int,
  optionalId,
  optionalText,
  utcTime,
} from "@/modules/evaluation/forms";
import { addFeedback, publishRubric, publishScorecard } from "./performance";
import {
  archiveBatch,
  decideClosure,
  recommend,
  recordHiring,
  submitReflection,
} from "./service";
import {
  activeDocumentKinds,
  allowedGrades,
  issueAlumniDocument,
  issueDocument,
  revokeDocument,
  saveDocumentTemplate,
} from "./documents";
import {
  archiveAnnouncement,
  saveAnnouncement,
  saveNotificationPreferences,
  scheduleAnnouncement,
} from "./communications";

export async function closureAction(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity(),
    db = getDb(),
    data = Object.fromEntries(form);
  try {
    let message = "Saved.";
    const checked = (key: string) => data[key] === "on";
    switch (data.intent) {
      case "rubric": {
        const weights = Object.fromEntries(
          scoreCategories.map((key) => [key, int(0, 100).parse(data[key])]),
        ) as Weights;
        await publishRubric(db, actor.id, id.parse(data.course), weights, {
          attendance: int(0, 100).parse(data.minimum),
          curriculum: checked("curriculum"),
          assignments: checked("requireTasks"),
          projects: checked("requireProjects"),
          assessments: checked("requireExams"),
          feedback: checked("requireFeedback"),
        });
        message = "New rubric version published.";
        break;
      }
      case "feedback":
        await addFeedback(
          db,
          actor.id,
          id.parse(data.batch),
          id.parse(data.enrollment),
          z
            .object({
              weekOf: day,
              conduct: z
                .literal("")
                .transform(() => null)
                .or(int(0, 100)),
              strengths: field(5000),
              improvements: field(5000),
              actions: field(5000),
              privateNote: optionalText(5000),
            })
            .parse(data),
        );
        break;
      case "scorecard":
        await publishScorecard(
          db,
          actor.id,
          id.parse(data.batch),
          id.parse(data.enrollment),
        );
        message = "Scorecard published.";
        break;
      case "recommend":
        await recommend(
          db,
          actor.id,
          id.parse(data.batch),
          id.parse(data.enrollment),
          z
            .object({
              kind: z.enum(recommendationKind.enumValues),
              feedback: field(5000),
              privateNote: optionalText(5000),
            })
            .parse(data),
        );
        break;
      case "reflection":
        await submitReflection(
          db,
          actor.id,
          id.parse(data.enrollment),
          field(6000).parse(data.body),
        );
        break;
      case "decision": {
        const outcome = z
          .object({
            kind: z.enum(closureDecision.enumValues),
            reason: field(3000),
            endsOn: day.or(z.literal("")),
          })
          .parse(data);
        await decideClosure(db, actor.id, id.parse(data.enrollment), {
          ...outcome,
          endsOn: outcome.endsOn || undefined,
        });
        message =
          outcome.kind === "completed"
            ? "Completion approved. The certificate can now be issued."
            : "Enrollment decision recorded.";
        break;
      }
      case "hiring":
        await recordHiring(
          db,
          actor.id,
          id.parse(data.enrollment),
          z.enum(hiringKind.enumValues).parse(data.kind),
          field(3000).parse(data.note),
        );
        break;
      case "archive-batch":
        await archiveBatch(db, actor.id, id.parse(data.batch));
        break;
      case "template":
        await saveDocumentTemplate(
          db,
          actor.id,
          z.enum(activeDocumentKinds).parse(data.kind),
          field(180).parse(data.title),
          field(8000).parse(data.body),
        );
        break;
      case "issue":
      case "issue-alumni": {
        const rawCount =
          typeof data.studentCount === "string" ? data.studentCount.trim() : "";
        const studentCount = rawCount
          ? z.coerce.number().int().min(1).max(10000).parse(rawCount)
          : undefined;
        const phoneRaw =
          typeof data.phone === "string" ? data.phone.trim() : "";
        const phone = phoneRaw
          ? z
              .string()
              .min(7)
              .max(40)
              .regex(/^[+()\d\s-]+$/)
              .parse(phoneRaw)
          : undefined;
        const college =
          typeof data.college === "string"
            ? data.college.trim().slice(0, 160) || undefined
            : undefined;
        const degree =
          typeof data.degree === "string"
            ? data.degree.trim().slice(0, 160) || undefined
            : undefined;
        const gradeRaw =
          typeof data.grade === "string" ? data.grade.trim() : "";
        const grade = gradeRaw
          ? z.enum(allowedGrades).parse(gradeRaw)
          : undefined;
        const startsRaw =
          typeof data.startsOn === "string" ? data.startsOn.trim() : "";
        const startsOn = startsRaw ? day.parse(startsRaw) : undefined;
        const endsRaw =
          typeof data.endsOn === "string" ? data.endsOn.trim() : "";
        const endsOn = endsRaw ? day.parse(endsRaw) : undefined;
        const batch =
          typeof data.batch === "string"
            ? data.batch.trim().slice(0, 80) || undefined
            : undefined;
        const internCode =
          typeof data.internCode === "string"
            ? data.internCode.trim().slice(0, 80) || undefined
            : undefined;
        const rawWeeks =
          typeof data.durationWeeks === "string"
            ? data.durationWeeks.trim()
            : "";
        const durationWeeks = rawWeeks
          ? z.coerce.number().int().min(1).max(104).parse(rawWeeks)
          : undefined;
        const details = {
          studentCount,
          phone,
          college,
          degree,
          grade,
          startsOn,
          endsOn,
          batch,
          internCode,
          durationWeeks,
        };
        if (data.intent === "issue-alumni") {
          await issueAlumniDocument(
            db,
            actor.id,
            id.parse(data.alumni),
            z.enum(activeDocumentKinds).parse(data.kind),
            optionalId.parse(data.replaces) || undefined,
            details,
          );
        } else {
          await issueDocument(
            db,
            actor.id,
            id.parse(data.enrollment),
            z.enum(activeDocumentKinds).parse(data.kind),
            optionalId.parse(data.replaces) || undefined,
            details,
          );
        }
        message = "Document issued.";
        break;
      }
      case "revoke":
        await revokeDocument(
          db,
          actor.id,
          id.parse(data.document),
          field(3000).parse(data.reason),
        );
        break;
      case "announcement": {
        const values = z
          .object({
            title: field(180),
            body: field(7000),
            scope: z.enum(["company", "course", "batch"]),
            target: optionalId,
            scheduledAt: utcTime.or(z.literal("")),
          })
          .parse(data);
        await saveAnnouncement(
          db,
          actor.id,
          {
            ...values,
            target: values.target || undefined,
            scheduledAt: values.scheduledAt || new Date(),
            draft: checked("draft"),
          },
          !actor.roles.includes("admin"),
        );
        break;
      }
      case "publish-announcement":
        await scheduleAnnouncement(
          db,
          actor.id,
          id.parse(data.announcement),
          utcTime.or(z.literal("")).parse(data.scheduledAt) || new Date(),
          !actor.roles.includes("admin"),
          optionalId.parse(data.batch) || undefined,
        );
        break;
      case "archive-announcement":
        await archiveAnnouncement(
          db,
          actor.id,
          id.parse(data.announcement),
          !actor.roles.includes("admin"),
          optionalId.parse(data.batch) || undefined,
        );
        break;
      case "preferences":
        await saveNotificationPreferences(db, actor.id, {
          announcements: checked("announcements"),
          reminders: checked("reminders"),
        });
        break;
      default:
        throw new AdmissionError("Choose a supported lifecycle action.");
    }
    for (const path of [
      "/admin",
      "/alumni",
      "/mentor",
      "/intern",
      "/management",
      "/notifications",
    ])
      revalidatePath(path, "layout");
    return { success: true, message };
  } catch (error) {
    return actionError(error);
  }
}
