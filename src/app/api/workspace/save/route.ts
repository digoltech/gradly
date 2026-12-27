import { getSessionUser } from "@/modules/auth/server";
import { appOrigin } from "@/lib/env";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { AdmissionError } from "@/modules/admissions/rules";
import { saveCourseForm } from "@/modules/admissions/course-form";
import { attendancePolicyForm } from "@/modules/daily/policy-form";
import { saveAttendancePolicy } from "@/modules/daily/attendance";
import { StaffActionError } from "@/modules/staff/service";
import { CommitUnconfirmedError } from "@/db/commit-statement";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  if (request.headers.get("origin") !== appOrigin()) {
    return Response.json(
      { success: false, message: "Invalid save request." },
      { status: 403, headers },
    );
  }
  const operation = new URL(request.url).searchParams.get("operation");
  if (operation !== "course" && operation !== "attendance-policy") {
    return Response.json(
      { success: false, message: "Unknown save operation." },
      { status: 400, headers },
    );
  }
  if (Number(request.headers.get("content-length")) > 1_048_576) {
    return Response.json(
      { success: false, message: "The form is too large." },
      { status: 413, headers },
    );
  }
  const started = performance.now();
  // The services check current grants and record scope under their transaction guards.
  // Loading grants here as well adds a redundant database round trip.
  const actor = await getSessionUser();
  const authenticated = performance.now();
  if (!actor?.emailVerified) {
    return Response.json(
      { success: false, message: "Sign in with an authorized staff account." },
      { status: 403, headers },
    );
  }
  const form = await request.formData().catch(() => null);
  if (!form || form.get("intent") !== operation) {
    return Response.json(
      { success: false, message: "Invalid save form." },
      { status: 400, headers },
    );
  }
  try {
    const db = getDb();
    const responseHeaders = () => ({
      ...headers,
      "Server-Timing": `session;dur=${(authenticated - started).toFixed(1)}, mutation;dur=${(performance.now() - authenticated).toFixed(1)}`,
    });
    if (operation === "course") {
      const id = await saveCourseForm(db, actor.id, form);
      revalidatePath("/admin/courses", "layout");
      revalidatePath("/programs", "layout");
      revalidatePath("/admin");
      return Response.json(
        { success: true, message: "Saved.", next: `/admin/courses/${id}` },
        { headers: responseHeaders() },
      );
    }
    const { batchId, input } = attendancePolicyForm(form);
    await saveAttendancePolicy(db, actor.id, batchId, input);
    for (const path of ["/intern", "/mentor", "/admin", "/notifications"])
      revalidatePath(path, "layout");
    return Response.json(
      { success: true, message: "Saved." },
      { headers: responseHeaders() },
    );
  } catch (error) {
    if (error instanceof CommitUnconfirmedError) {
      return Response.json(
        {
          success: false,
          message:
            "The save could not be confirmed. Refresh the page before trying again.",
        },
        { status: 503, headers },
      );
    }
    if (error instanceof StaffActionError && error.code === "FORBIDDEN") {
      return Response.json(
        {
          success: false,
          message: "Sign in with an authorized staff account.",
        },
        { status: 403, headers },
      );
    }
    if (!(error instanceof AdmissionError) && !(error instanceof z.ZodError))
      console.error("A workspace save failed.");
    const message =
      error instanceof AdmissionError
        ? error.message
        : error instanceof z.ZodError
          ? "Check the form fields and try again."
          : "The change could not be saved. Try again.";
    return Response.json({ success: false, message }, { headers });
  }
}
