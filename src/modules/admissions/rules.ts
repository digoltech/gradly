import { z } from "zod";

const short = z.string().trim().min(1).max(160);
const long = z.string().trim().min(1).max(6000);
const optional = z.string().trim().max(2000);
export const id = z.uuid();
export const day = z.iso.date();
const optionalDay = z.union([day, z.literal("")]);
const optionalId = z.union([id, z.literal("")]);
const web = z.union([z.literal(""), z.url({ protocol: /^https?$/ })]);

export const courseFields = z
  .object({
    slug: z
      .string()
      .trim()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(90),
    title: short,
    category: short,
    description: long,
    durationWeeks: z.coerce.number().int().min(1).max(104),
    objectives: long,
    prerequisites: optional,
    stack: optional,
    completionRules: optional,
    thumbnail: web,
    opensOn: optionalDay,
    closesOn: optionalDay,
    status: z.enum(["draft", "published", "archived"]),
  })
  .refine(
    (x) => !x.opensOn || !x.closesOn || x.opensOn <= x.closesOn,
    "Registration end must follow the start.",
  );

export const batchFields = z
  .object({
    label: short,
    courseId: id,
    curriculumId: optionalId,
    mentorId: short,
    startsOn: day,
    endsOn: day,
    capacity: z.coerce.number().int().min(1).max(1000),
    mode: z.enum(["onsite", "remote", "hybrid"]),
    timeZone: short.refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    }),
    schedule: long,
    holidays: optional,
    policy: optional,
    joiningInstructions: long,
    status: z.enum(["draft", "upcoming", "active", "completed", "archived"]),
  })
  .refine((x) => x.startsOn <= x.endsOn, "Batch end must follow the start.");

export const inquiryFields = z.object({
  name: short,
  email: z
    .email()
    .max(254)
    .transform((x) => x.toLowerCase()),
  phone: z.string().trim().max(40),
  college: optional,
  source: z.enum(["website", "referral", "phone", "walk-in", "other"]),
  message: long,
  courseId: optionalId,
  consent: z.literal("on"),
});

export const applicationSteps = [
  z.object({
    name: short,
    phone: z.string().trim().min(7).max(40),
    address: optional,
  }),
  z.object({
    college: short,
    degree: short,
    branch: optional,
    semester: optional,
    graduationYear: z.string().regex(/^20\d{2}$/),
    cgpa: z.string().trim().max(10),
  }),
  z.object({
    skills: long,
    experience: optional,
    github: web,
    linkedin: web,
    portfolio: web,
  }),
  z.object({
    batchId: optionalId,
    mode: z.enum(["onsite", "remote", "hybrid"]),
    joiningDate: optionalDay,
    duration: optional,
  }),
] as const;

export const enrollmentStates = [
  "upcoming",
  "active",
  "on_hold",
  "extended",
  "completed",
  "discontinued",
  "terminated",
] as const;
export const occupiedStates = [
  "upcoming",
  "active",
  "on_hold",
  "extended",
  "completed",
] as const;
export const unresolvedStates = [
  "upcoming",
  "active",
  "on_hold",
  "extended",
] as const;
export const editableStates = ["draft", "revision"] as const;
export function isEditable(value: string) {
  return editableStates.some((state) => state === value);
}
export function localDay(zone = "Asia/Kolkata") {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  return ["year", "month", "day"]
    .map((type) => parts.find((part) => part.type === type)?.value)
    .join("-");
}
export type BatchEligibilityInput = {
  status: string;
  endsOn: string;
  timeZone: string;
  curriculumId: string | null;
  curriculumPublished: boolean;
  mentorId: string | null;
  mentorStatus: string | null;
  mentorHasRole: boolean;
  occupied: number;
  capacity: number;
};
export function batchIneligibilityReason(
  batch: BatchEligibilityInput,
  today = localDay(batch.timeZone),
): string | null {
  if (!["upcoming", "active"].includes(batch.status))
    return batch.status.replaceAll("_", " ");
  if (batch.endsOn < today) return "ended";
  if (!batch.curriculumId || !batch.curriculumPublished)
    return "no published curriculum";
  if (
    !batch.mentorId ||
    batch.mentorStatus !== "active" ||
    !batch.mentorHasRole
  )
    return "no active mentor";
  if (batch.occupied >= batch.capacity) return "full";
  return null;
}
export class AdmissionError extends Error {}
