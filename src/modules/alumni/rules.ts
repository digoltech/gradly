import { z } from "zod";

const shortText = z.string().trim().min(1).max(160);

export const internshipYears = [2025, 2026] as const;

export const alumniBatchOptions = [
  "batch-1",
  "batch-2",
  "batch-3",
  "batch-4",
  "BBG1",
  "BB2",
  "BBG3",
  "BB4",
  "BB5",
  "BG6",
  "BB7",
  "BB8",
  "BBG10",
  "BG9-3M",
  "BB11",
  "BB13",
  "BB14",
] as const;

export const degreeOptions = [
  "BCA",
  "MCA",
  "B.Sc",
  "M.Sc",
  "BA",
  "MA",
  "B.Com",
  "M.Com",
  "BBA",
  "MBA",
  "B.Tech",
  "M.Tech",
  "B.E",
  "M.E",
  "Diploma",
  "PGDCA",
] as const;

export const alumniStep1Schema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(120),
  phone: z
    .string()
    .trim()
    .min(7, "Enter a valid phone number.")
    .max(40, "Phone number is too long.")
    .regex(/^[+()\d\s-]+$/, "Enter a valid phone number."),
});

export const alumniStep2Schema = z.object({
  program: shortText,
  batch: z.string().trim().max(80).optional().default(""),
  internshipYear: z.coerce
    .number()
    .int("Enter a four-digit year.")
    .min(1990, "Enter a year between 1990 and 2100.")
    .max(2100, "Enter a year between 1990 and 2100."),
  college: shortText,
  degree: shortText,
});

export class AlumniError extends Error {}
