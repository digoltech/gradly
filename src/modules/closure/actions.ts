"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import {
  closureDecision,
  documentKind,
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
          z.enum(documentKind.enumValues).parse(data.kind),
          field(180).parse(data.title),
          field(8000).parse(data.body),
        );
        break;
      case "issue":
        await issueDocument(
          db,
          actor.id,
          id.parse(data.enrollment),
          z.enum(documentKind.enumValues).parse(data.kind),
          optionalId.parse(data.replaces) || undefined,
        );
        message = "Document issued.";
        break;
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
