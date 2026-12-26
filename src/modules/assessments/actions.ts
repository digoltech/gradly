"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import type { Result } from "@/modules/admissions/actions";
import { AdmissionError, id } from "@/modules/admissions/rules";
import { requireIdentity } from "@/modules/auth/server";
import {
  actionError,
  field,
  int,
  lines,
  optionalId,
  optionalText,
  utcTime,
} from "@/modules/evaluation/forms";
import {
  configureAssessment,
  createQuestion,
  gradeExam,
  saveExam,
  startExam,
} from "./service";

export async function assessmentAction(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity(),
    db = getDb(),
    data = Object.fromEntries(form);
  const role = actor.roles.includes("admin") ? "admin" : "mentor";
  let next: string | undefined;
  try {
    switch (data.intent) {
      case "question": {
        const fields = z
          .object({
            kind: z.enum([
              "mcq",
              "descriptive",
              "debugging",
              "coding",
              "practical",
              "viva",
            ]),
            prompt: field(10000),
            rubric: optionalText(8000),
            maxMarks: int(1, 1000),
            batchId: id,
          })
          .parse(data);
        const choices = z.array(field(1000)).max(10).parse(lines(data.choices));
        const correctChoice =
          fields.kind === "mcq"
            ? int(1, 10).parse(data.correctChoice) - 1
            : null;
        const question = await createQuestion(
          db,
          actor.id,
          fields.batchId,
          { ...fields, choices, correctChoice },
          optionalId.parse(data.questionId) || undefined,
        );
        next =
          "/" +
          role +
          "/assessments/questions?batch=" +
          fields.batchId +
          "&question=" +
          question;
        break;
      }
      case "configure": {
        const fields = z
          .object({
            batchId: id,
            title: field(180),
            instructions: field(10000),
            opensAt: utcTime,
            closesAt: utcTime,
            duration: int(1, 720),
            attemptLimit: int(1, 10),
            passMark: int(0, 100000),
          })
          .parse(data);
        const selected = z
          .array(id)
          .min(1)
          .max(60)
          .parse(form.getAll("question"))
          .map((questionId) => ({
            id: questionId,
            position: int(1, 10000).parse(data["position-" + questionId]),
          }))
          .sort((a, b) => a.position - b.position)
          .map((question) => question.id);
        const enrollments = z.array(id).max(250).parse(form.getAll("member"));
        const assessment = await configureAssessment(
          db,
          actor.id,
          fields,
          selected,
          enrollments,
          data.publish === "on",
          optionalId.parse(data.assessmentId) || undefined,
        );
        next = "/" + role + "/assessments/" + assessment;
        break;
      }
      case "start": {
        const allocation = id.parse(data.allocation);
        const attempt = await startExam(db, actor.id, allocation);
        next =
          "/intern/assessments/" + allocation + "/attempt?attempt=" + attempt;
        break;
      }
      case "grade": {
        const fields = z
          .object({ batchId: id, attemptId: id, feedback: optionalText(8000) })
          .parse(data);
        const manual = z
          .array(id)
          .max(60)
          .parse(form.getAll("manual"))
          .flatMap((questionId) => {
            const raw = data["mark-" + questionId];
            return raw === ""
              ? []
              : [
                  {
                    questionId,
                    marks: int(0, 1000).parse(raw),
                    feedback: optionalText(4000).parse(
                      data["feedback-" + questionId],
                    ),
                  },
                ];
          });
        await gradeExam(
          db,
          actor.id,
          fields.batchId,
          fields.attemptId,
          manual,
          fields.feedback,
          data.publish === "on",
        );
        break;
      }
      default:
        throw new AdmissionError("Choose a supported assessment action.");
    }
    for (const route of ["/admin", "/intern", "/mentor", "/notifications"])
      revalidatePath(route, "layout");
  } catch (error) {
    return actionError(error);
  }
  if (next) redirect(next);
  return { success: true, message: "Saved." };
}

const saveInput = z.object({
  attemptId: id,
  answerVersion: int(0, 10000000),
  submit: z.boolean(),
  answers: z
    .record(id, z.object({ value: optionalText(12000), fileId: id.optional() }))
    .refine((x) => Object.keys(x).length <= 60),
});
export async function saveExamAction(raw: unknown) {
  const actor = await requireIdentity();
  try {
    const data = saveInput.parse(raw);
    const saved = await saveExam(
      getDb(),
      actor.id,
      data.attemptId,
      data.answers,
      data.answerVersion,
      data.submit,
    );
    return {
      success: true as const,
      answerVersion: saved.answerVersion,
      state: saved.state,
    };
  } catch (error) {
    return { success: false as const, message: actionError(error).message };
  }
}
