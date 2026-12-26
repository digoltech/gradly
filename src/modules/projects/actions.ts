"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireIdentity } from "@/modules/auth/server";
import type { Result } from "@/modules/admissions/actions";
import { AdmissionError, day, id } from "@/modules/admissions/rules";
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
  createProject,
  evaluateProject,
  internUpdate,
  mentorActivity,
  projectStatus,
  recordMilestone,
  saveTemplate,
  submitProject,
} from "./service";

function refresh() {
  for (const route of ["/admin", "/intern", "/mentor", "/notifications"])
    revalidatePath(route, "layout");
}
export async function projectAction(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity(),
    db = getDb();
  const data = Object.fromEntries(form);
  let next: string | undefined;
  try {
    const role = actor.roles.includes("admin") ? "admin" : "mentor";
    switch (data.intent) {
      case "template": {
        const metadata = z
          .object({
            name: field(150),
            category: field(100),
            description: field(10000),
            goals: field(10000),
            stack: field(1000),
            difficulty: z.enum(["beginner", "intermediate", "advanced"]),
            references: optionalText(8000),
            deliverables: field(8000),
          })
          .parse(data);
        const milestones = z
          .array(z.object({ offset: int(0, 365), title: field(180) }))
          .min(1)
          .max(25)
          .parse(
            lines(data.milestones).map((line) => {
              const [offset, ...title] = line.split("|");
              return { offset: offset.trim(), title: title.join("|") };
            }),
          );
        const rubric = z
          .array(z.object({ max: int(1, 1000), label: field(180) }))
          .min(1)
          .max(25)
          .parse(
            lines(data.rubric).map((line) => {
              const [max, ...label] = line.split("|");
              return { max: max.trim(), label: label.join("|") };
            }),
          );
        const template = await saveTemplate(
          db,
          actor.id,
          {
            ...metadata,
            milestones,
            rubric,
            requireFile: data.requireFile === "on",
            requireLink: data.requireLink === "on",
          },
          data.duplicate === "on"
            ? undefined
            : optionalId.parse(data.previous) || undefined,
        );
        next = "/admin/project-library/" + template;
        break;
      }
      case "create": {
        const fields = z
          .object({
            templateId: id,
            batchId: id,
            title: field(180),
            instructions: field(10000),
            startsOn: day,
            dueOn: day,
          })
          .parse(data);
        const members = z
          .array(id)
          .min(1)
          .max(150)
          .parse(form.getAll("member"))
          .map((enrollmentId) => ({
            enrollmentId,
            responsibility:
              optionalText(250).parse(data["role-" + enrollmentId] ?? "") ||
              "Project contributor",
          }));
        const project = await createProject(db, actor.id, {
          ...fields,
          members,
          publish: data.publish === "on",
        });
        next = "/" + role + "/projects/" + project;
        break;
      }
      case "visibility":
        await projectStatus(
          db,
          actor.id,
          id.parse(data.batchId),
          id.parse(data.projectId),
          data.publish === "on",
        );
        break;
      case "update":
        await internUpdate(
          db,
          actor.id,
          id.parse(data.projectId),
          z.enum(["update", "blocker"]).parse(data.kind),
          field(8000).parse(data.body),
          optionalText(2000).parse(data.link) || undefined,
        );
        break;
      case "mentor-activity":
        await mentorActivity(
          db,
          actor.id,
          id.parse(data.batchId),
          id.parse(data.projectId),
          field(8000).parse(data.body),
          optionalId.parse(data.blockerId) || undefined,
        );
        break;
      case "milestone": {
        const batchId = optionalId.parse(data.batchId);
        await recordMilestone(
          db,
          actor.id,
          id.parse(data.projectId),
          id.parse(data.milestoneId),
          z.enum(["pending", "in_progress", "completed"]).parse(data.state),
          batchId
            ? {
                batchId,
                ownerId: optionalId.parse(data.ownerId) || null,
                dueOn: day.parse(data.dueOn),
              }
            : undefined,
        );
        break;
      }
      case "submission": {
        const projectId = id.parse(data.projectId);
        const links = z.array(field(2000)).max(10).parse(lines(data.links));
        const fileIds = z.array(id).max(10).parse(form.getAll("file"));
        await submitProject(db, actor.id, projectId, {
          note: optionalText(10000).parse(data.note),
          links,
          fileIds,
        });
        break;
      }
      case "evaluation": {
        const demoAt = optionalText(16).parse(data.demoAt);
        const body = z
          .object({
            feedback: optionalText(8000),
            privateNote: optionalText(8000),
            demoRecord: optionalText(6000),
            revisionBy: z.union([day, z.literal("")]),
          })
          .parse(data);
        const points = z
          .array(int(0, 1000))
          .min(1)
          .max(25)
          .parse(form.getAll("mark"));
        const contributions = z
          .array(id)
          .min(1)
          .max(150)
          .parse(form.getAll("member"))
          .map((enrollmentId) => ({
            enrollmentId,
            points: int(0, 25000).parse(data["points-" + enrollmentId]),
            feedback: optionalText(6000).parse(
              data["feedback-" + enrollmentId],
            ),
          }));
        await evaluateProject(
          db,
          actor.id,
          id.parse(data.batchId),
          id.parse(data.projectId),
          id.parse(data.attemptId),
          {
            ...body,
            demoAt: demoAt ? utcTime.parse(demoAt) : null,
            points,
            contributions,
            revisionBy: body.revisionBy || null,
            publish: data.publish === "on",
          },
        );
        break;
      }
      default:
        throw new AdmissionError("Choose a supported project action.");
    }
    refresh();
  } catch (error) {
    return actionError(error);
  }
  if (next) redirect(next);
  return { success: true, message: "Saved." };
}
