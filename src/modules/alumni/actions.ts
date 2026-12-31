"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { requireIdentity } from "@/modules/auth/server";
import type { Result } from "@/modules/admissions/actions";
import { AlumniError, alumniStep1Schema, alumniStep2Schema } from "./rules";
import { saveAlumniStep1, saveAlumniStep2 } from "./service";

function formatError(error: unknown): Result {
  if (error instanceof AlumniError)
    return { success: false, message: error.message };
  if (error instanceof z.ZodError)
    return {
      success: false,
      message: error.issues
        .map((issue) => issue.message)
        .slice(0, 3)
        .join(" "),
    };
  console.error("A student registration operation failed.");
  return {
    success: false,
    message: "Could not save your details. Try again.",
  };
}

export async function saveAlumni(
  _: Result | null,
  form: FormData,
): Promise<Result> {
  const actor = await requireIdentity("/alumni/register");
  const raw = Object.fromEntries(form);
  const step = Number(raw.step);
  try {
    const db = getDb();
    if (step === 1) {
      await saveAlumniStep1(db, actor.id, alumniStep1Schema.parse(raw));
      return {
        success: true,
        message: "Details saved.",
        next: "/alumni/register?step=2",
      };
    }
    if (step === 2) {
      await saveAlumniStep2(db, actor.id, alumniStep2Schema.parse(raw));
      revalidatePath("/alumni");
      revalidatePath("/admin/alumni");
    } else {
      throw new AlumniError("Invalid registration step.");
    }
  } catch (error) {
    return formatError(error);
  }
  redirect("/alumni?saved=1");
}
