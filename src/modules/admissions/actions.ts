"use server";
import { saveCourseForm } from "./course-form";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import {
  colleges,
  enrollments,
  internProfiles,
  registrationForms,
  user,
} from "@/db/schema";
import { digest } from "@/lib/crypto";
import { requireIdentity, requireWorkspace } from "@/modules/auth/server";
import {
  AdmissionError,
  batchFields,
  day,
  enrollmentStates,
  id,
  inquiryFields,
} from "./rules";
import {
  adminChange,
  applicantChange,
  audit,
  changeEnrollment,
  decideApplication,
  recordInquiry,
  saveBatch,
  saveCurriculum,
  saveStep,
  startApplication,
  submitApplication,
  updateInquiry,
} from "./service";

export type Result = { success: boolean; message: string; next?: string };
const good = (message: string, next?: string): Result => ({
  success: true,
  message,
  next,
});
const failure = (error: unknown): Result => {
  if (error instanceof AdmissionError)
    return { success: false, message: error.message };
  if (error instanceof z.ZodError)
    return {
      success: false,
      message: error.issues
        .map((x) =>
          x.path.length ? `${x.path.join(" ")}: ${x.message}` : x.message,
        )
        .slice(0, 3)
        .join(". "),
    };
  if (
    error &&
    typeof error === "object" &&
    "cause" in error &&
    error.cause &&
    typeof error.cause === "object" &&
    "code" in error.cause &&
    error.cause.code === "23505"
  )
    return {
      success: false,
      message: "This name or reference is already in use.",
    };
  console.error("An admissions operation failed.");
  return {
    success: false,
    message: "The change could not be completed. Try again.",
  };
};

export async function publicInquiry(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  try {
    const data = inquiryFields.parse(Object.fromEntries(form));
    const request = await headers();
    const db = getDb();
    const addresses = [
      [
        "ip",
        request.get("x-forwarded-for")?.split(",")[0].trim() || "unknown",
        20,
      ],
      ["address", data.email, 5],
    ] as const;
    for (const [kind, value, limit] of addresses) {
      const key = "inquiries:" + kind + ":" + digest(value);
      const now = Date.now();
      const [counter] = (
        await db.execute<{
          count: number;
        }>(sql`insert into auth_rate_limits (id,key,count,last_request) values (${key},${key},1,${now})
        on conflict (key) do update set count=case when auth_rate_limits.last_request < ${now - 600000} then 1 else auth_rate_limits.count+1 end,
        last_request=${now} returning count::int`)
      ).rows;
      if (counter.count > limit)
        throw new AdmissionError(
          "Too many contact requests. Try again in ten minutes.",
        );
    }
    const ref = await recordInquiry(db, { ...data, source: "website" });
    revalidatePath("/admin/inquiries");
    return good(`Message received. Reference ${ref}.`);
  } catch (error) {
    return failure(error);
  }
}

export async function begin(form: FormData) {
  const courseId = id.parse(form.get("courseId"));
  const actor = await requireIdentity(`/apply?course=${courseId}`);
  let target = "/apply";
  try {
    target = `/application?application=${await startApplication(getDb(), actor.id, courseId)}`;
  } catch {
    target = "/apply?closed=1";
  }
  redirect(target);
}

export async function editApplication(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity();
  try {
    const fields = z
      .record(z.string(), z.string())
      .parse(Object.fromEntries(form));
    const applicationId = id.parse(fields.applicationId);
    if (fields.intent === "submit") {
      await submitApplication(
        getDb(),
        actor.id,
        applicationId,
        fields,
        fields.consent === "on",
      );
      revalidatePath("/admin/applications");
    } else {
      const step = z.coerce.number().int().min(1).max(4).parse(fields.step);
      await saveStep(getDb(), actor.id, applicationId, step, fields);
      return good(
        "Draft saved.",
        `/application?application=${applicationId}&step=${fields.intent === "save" ? step : step + 1}`,
      );
    }
  } catch (error) {
    return failure(error);
  }
  redirect("/application/status");
}

export async function adminForm(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireWorkspace("admin");
  const db = getDb();
  const f = Object.fromEntries(form);
  const optId = z.union([id, z.literal("")]).optional();
  const message = z.string().trim().max(3000);
  let next: string | undefined;
  try {
    switch (f.intent) {
      case "course": {
        const saved = await saveCourseForm(db, actor.id, form);
        next = `/admin/courses/${saved}`;
        break;
      }
      case "curriculum": {
        await saveCurriculum(
          db,
          actor.id,
          id.parse(f.id),
          z.string().trim().min(1).max(6000).parse(f.overview),
          f.publish === "on",
        );
        break;
      }
      case "batch": {
        const duplicate = f.duplicate === "on";
        const data = batchFields.parse(f);
        const saved = await saveBatch(
          db,
          actor.id,
          duplicate ? { ...data, status: "draft" } : data,
          duplicate ? undefined : optId.parse(f.id) || undefined,
        );
        next = `/admin/batches/${saved}`;
        break;
      }
      case "newInquiry": {
        next = `/admin/inquiries/${await recordInquiry(db, inquiryFields.parse(f))}`;
        break;
      }
      case "inquiry": {
        const data = z
          .object({
            status: z.enum([
              "new",
              "contacted",
              "interested",
              "registered",
              "enrolled",
              "closed",
            ]),
            followUp: z.union([day, z.literal("")]),
            ownerId: z.string().max(100),
            note: message,
          })
          .parse(f);
        await updateInquiry(db, actor.id, id.parse(f.id), {
          ...data,
          ownerId: data.ownerId || null,
          followUp: data.followUp || null,
          convert: f.convert === "on",
        });
        break;
      }
      case "decision": {
        const ids = z
          .array(id)
          .min(1)
          .max(25)
          .parse(form.getAll("applicationId"));
        const data = z
          .object({
            status: z.enum(["approved", "rejected", "revision"]),
            batchId: z.union([id, z.literal("")]),
            note: message,
            internal: message,
          })
          .parse(f);
        if (data.status !== "approved" && !data.note)
          throw new AdmissionError("Enter a reason for the applicant.");
        if (data.status === "approved" && !data.batchId)
          throw new AdmissionError("Choose a batch.");
        const results = [];
        for (const applicationId of new Set(ids)) {
          try {
            await decideApplication(db, actor.id, applicationId, data);
            results.push(`${applicationId}: saved`);
          } catch (error) {
            results.push(`${applicationId}: ${failure(error).message}`);
          }
        }
        const all = results.every((x) => x.endsWith(": saved"));
        revalidatePath("/admin/applications", "layout");
        return {
          success: all,
          message:
            ids.length === 1 && all ? "Decision saved." : results.join("\n"),
        };
      }
      case "enrollment": {
        const data = z
          .object({
            batchId: id,
            endsOn: day,
            state: z.enum(enrollmentStates),
            reason: z.string().trim().min(1).max(1000),
          })
          .parse(f);
        await changeEnrollment(db, actor.id, id.parse(f.id), data);
        break;
      }
      case "college": {
        const name = z.string().trim().min(2).max(160).parse(f.name);
        await adminChange(db, actor.id, async (tx) => {
          const [row] = await tx
            .insert(colleges)
            .values({ name })
            .onConflictDoUpdate({
              target: colleges.name,
              set: { archived: f.archived === "on" },
            })
            .returning();
          if (f.archived === "on")
            await tx
              .update(colleges)
              .set({ archived: true })
              .where(eq(colleges.id, row.id));
          await audit(tx, actor.id, "college.saved", "college", row.id);
        });
        break;
      }
      case "registration": {
        const lines = String(f.fields ?? "")
          .split("\n")
          .map((x) => x.trim())
          .filter(Boolean);
        if (lines.length > 8 || lines.some((x) => x.length > 80))
          throw new AdmissionError(
            "Use up to eight fields, each under 80 characters.",
          );
        const extraFields = lines.map((x) => ({
          label: x.replace(/\*$/, "").trim(),
          required: x.endsWith("*"),
        }));
        if (
          extraFields.some((x) => !x.label) ||
          new Set(extraFields.map((x) => x.label)).size !==
            extraFields.length ||
          extraFields.some((x) =>
            /^(name|phone|college|degree|graduationYear|skills|portfolio|batchId)$/i.test(
              x.label,
            ),
          )
        )
          throw new AdmissionError("Each field needs a distinct label.");
        await adminChange(db, actor.id, async (tx) => {
          const [{ version }] = await tx
            .select({
              version: sql<number>`coalesce(max(${registrationForms.version}),1)::int`,
            })
            .from(registrationForms);
          await tx
            .insert(registrationForms)
            .values({ version: version + 1, extraFields });
          await audit(
            tx,
            actor.id,
            "registration.version_published",
            "registration_form",
            String(version + 1),
          );
        });
        break;
      }
      default:
        throw new AdmissionError("Choose a supported action.");
    }
    if (f.intent === "course") {
      revalidatePath("/admin/courses", "layout");
      revalidatePath("/programs", "layout");
      revalidatePath("/admin");
    } else {
      revalidatePath("/admin", "layout");
      revalidatePath("/programs", "layout");
    }
    return good("Saved.", next);
  } catch (error) {
    return failure(error);
  }
}

export async function updateIntern(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity();
  try {
    const db = getDb();
    if (form.get("intent") === "acknowledge") {
      await applicantChange(db, actor.id, async (tx) => {
        const key = id.parse(form.get("id"));
        const [row] = await tx
          .select({
            id: enrollments.id,
            state: enrollments.state,
            acknowledgedAt: enrollments.acknowledgedAt,
          })
          .from(enrollments)
          .innerJoin(
            internProfiles,
            eq(internProfiles.id, enrollments.profileId),
          )
          .where(
            and(eq(enrollments.id, key), eq(internProfiles.userId, actor.id)),
          );
        if (
          !row ||
          !["upcoming", "active", "extended", "on_hold"].includes(row.state)
        )
          throw new AdmissionError("Enrollment is unavailable.");
        if (!row.acknowledgedAt)
          await tx
            .update(enrollments)
            .set({ acknowledgedAt: new Date() })
            .where(eq(enrollments.id, key));
      });
      revalidatePath("/intern");
      revalidatePath("/intern/onboarding");
    } else {
      const data = z
        .object({
          phone: z.string().trim().min(7).max(40),
          skills: z.string().trim().min(1).max(6000),
          portfolio: z.union([z.url({ protocol: /^https?$/ }), z.literal("")]),
        })
        .parse(Object.fromEntries(form));
      // Hold the active account row through this single-statement profile update.
      // A concurrent suspension must serialize with the edit.
      const account = db
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, actor.id),
            eq(user.status, "active"),
            eq(user.emailVerified, true),
          ),
        )
        .for("share");
      const [updated] = await db
        .update(internProfiles)
        .set(data)
        .where(eq(internProfiles.userId, account))
        .returning({ id: internProfiles.id });
      if (!updated)
        throw new AdmissionError(
          "An approved enrollment and active account are required.",
        );
      revalidatePath("/intern/profile");
      revalidatePath(`/admin/interns/${updated.id}`);
      revalidatePath(`/mentor/interns/${updated.id}`);
    }
    return good("Saved.");
  } catch (error) {
    return failure(error);
  }
}
