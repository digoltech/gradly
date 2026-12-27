import { z } from "zod";
import { AdmissionError, day, id } from "@/modules/admissions/rules";

const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/)
  .transform(
    (value) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3)),
  );
const fields = z.object({
  openAt: time,
  startAt: time,
  graceAt: time,
  cutoffAt: time,
  endAt: time,
  releaseOffset: z.coerce.number().int().min(-365).max(365),
  holidays: z.string().max(5000),
});

export function attendancePolicyForm(form: FormData) {
  const values = Object.fromEntries(form);
  const input = fields.parse(values);
  if (!(
    input.openAt <= input.startAt &&
    input.startAt <= input.graceAt &&
    input.graceAt < input.cutoffAt &&
    input.cutoffAt <= input.endAt
  )) {
    throw new AdmissionError("Use the order open, start, grace, cutoff, end.");
  }
  const days = z
    .array(z.coerce.number().int().min(0).max(6))
    .min(1)
    .max(7)
    .parse(form.getAll("day"));
  const holidays = z
    .array(day)
    .max(366)
    .parse(
      input.holidays
        .split(/[\n,]/)
        .map((value) => value.trim())
        .filter(Boolean),
    );
  return {
    batchId: id.parse(values.batchId),
    input: {
      ...input,
      days: [...new Set(days)],
      holidays,
      checkout: values.checkout === "on",
      verify: values.verify === "on",
    },
  };
}
