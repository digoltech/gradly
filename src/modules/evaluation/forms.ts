import { z } from "zod";
import { AdmissionError } from "@/modules/admissions/rules";

export const field = (max: number) => z.string().trim().min(1).max(max);
export const optionalText = (max: number) => z.string().trim().max(max);
export const int = (min: number, max: number) =>
  z
    .union([z.number(), z.string().trim().regex(/^\d+$/)])
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
export const optionalId = z.uuid().or(z.literal("")).optional();
export const lines = (value: unknown) =>
  optionalText(22000)
    .parse(value)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
export const utcTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/)
  .refine((value) => {
    const date = new Date(value + "Z");
    return (
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 16) === value
    );
  }, "Choose a valid UTC date and time.")
  .transform((value) => new Date(value + "Z"));
export function actionError(error: unknown) {
  if (error instanceof AdmissionError)
    return { success: false, message: error.message };
  if (error instanceof z.ZodError)
    return {
      success: false,
      message: error.issues
        .slice(0, 3)
        .map(
          (issue) =>
            (issue.path.length ? issue.path.join(" ") + ": " : "") +
            issue.message,
        )
        .join(". "),
    };
  console.error("A workspace action failed.");
  return {
    success: false,
    message: "The change could not be saved. Try again.",
  };
}
