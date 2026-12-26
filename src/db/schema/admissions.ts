import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").notNull().defaultNow();

export const programState = pgEnum("program_state", [
  "draft",
  "published",
  "archived",
]);
export const batchState = pgEnum("batch_state", [
  "draft",
  "upcoming",
  "active",
  "completed",
  "archived",
]);
export const trainingMode = pgEnum("training_mode", [
  "onsite",
  "remote",
  "hybrid",
]);
export const applicationState = pgEnum("application_state", [
  "draft",
  "pending",
  "revision",
  "approved",
  "rejected",
]);
export const inquiryState = pgEnum("inquiry_state", [
  "new",
  "contacted",
  "interested",
  "registered",
  "enrolled",
  "closed",
]);
export const enrollmentState = pgEnum("enrollment_state", [
  "upcoming",
  "active",
  "on_hold",
  "extended",
  "completed",
  "discontinued",
  "terminated",
]);
export const documentState = pgEnum("admission_document_state", [
  "pending",
  "clean",
  "rejected",
]);

export const courses = pgTable(
  "courses",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    title: text().notNull(),
    category: text().notNull(),
    description: text().notNull(),
    durationWeeks: integer("duration_weeks").notNull(),
    objectives: text().notNull(),
    prerequisites: text().notNull().default(""),
    stack: text().notNull().default(""),
    completionRules: text("completion_rules").notNull().default(""),
    thumbnail: text(),
    opensOn: date("opens_on"),
    closesOn: date("closes_on"),
    status: programState().notNull().default("draft"),
    createdAt: created(),
  },
  (t) => [check("course_duration_positive", sql`${t.durationWeeks} > 0`)],
);

export const curriculumVersions = pgTable(
  "curriculum_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    version: integer().notNull(),
    overview: text().notNull(),
    publishedAt: time("published_at"),
    createdAt: created(),
  },
  (t) => [unique().on(t.courseId, t.version), unique().on(t.courseId, t.id)],
);

export const batches = pgTable(
  "batches",
  {
    id: uuid().primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    curriculumId: uuid("curriculum_id").references(() => curriculumVersions.id),
    mentorId: text("mentor_id").references(() => user.id),
    label: text().notNull().unique(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    capacity: integer().notNull(),
    mode: trainingMode().notNull(),
    timeZone: text("time_zone").notNull(),
    schedule: text().notNull(),
    holidays: text().notNull().default(""),
    policy: text().notNull().default(""),
    joiningInstructions: text("joining_instructions").notNull(),
    status: batchState().notNull().default("draft"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.courseId, t.status),
    index().on(t.mentorId),
    check(
      "batch_dates_and_capacity",
      sql`${t.startsOn} <= ${t.endsOn} and ${t.capacity} > 0`,
    ),
  ],
);

export const registrationForms = pgTable("registration_forms", {
  version: integer().primaryKey(),
  extraFields: jsonb("extra_fields")
    .$type<{ label: string; required: boolean }[]>()
    .notNull()
    .default([]),
  createdAt: created(),
});

export const colleges = pgTable("colleges", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull().unique(),
  archived: boolean().notNull().default(false),
});

export const applications = pgTable(
  "applications",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    batchId: uuid("batch_id").references(() => batches.id),
    formVersion: integer("form_version")
      .notNull()
      .references(() => registrationForms.version),
    status: applicationState().notNull().default("draft"),
    step: integer().notNull().default(1),
    draft: jsonb().$type<Record<string, string>>().notNull().default({}),
    applicantFeedback: text("applicant_feedback"),
    createdAt: created(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index().on(t.userId),
    index().on(t.status, t.courseId, t.createdAt),
    unique().on(t.id, t.userId),
    index().on(t.batchId),
  ],
);

export const admissionDocuments = pgTable(
  "admission_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    bytes: integer().notNull(),
    expiresAt: time("expires_at").notNull(),
    status: documentState().notNull().default("pending"),
    createdAt: created(),
  },
  (t) => [index().on(t.applicationId, t.status)],
);

export const applicationRevisions = pgTable(
  "application_revisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    number: integer().notNull(),
    batchId: uuid("batch_id").references(() => batches.id),
    documentId: uuid("document_id")
      .notNull()
      .references(() => admissionDocuments.id),
    snapshot: jsonb().$type<Record<string, string>>().notNull(),
    consentAt: time("consent_at").notNull(),
    createdAt: created(),
  },
  (t) => [unique().on(t.applicationId, t.number)],
);

export const applicationDecisions = pgTable(
  "application_decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id),
    reviewerId: text("reviewer_id")
      .notNull()
      .references(() => user.id),
    status: applicationState().notNull(),
    applicantNotes: text("applicant_notes").notNull(),
    internalNotes: text("internal_notes").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.applicationId, t.createdAt)],
);

export const inquiries = pgTable(
  "inquiries",
  {
    id: uuid().primaryKey().defaultRandom(),
    name: text().notNull(),
    email: text().notNull(),
    phone: text().notNull(),
    college: text().notNull(),
    source: text().notNull(),
    message: text().notNull(),
    courseId: uuid("course_id").references(() => courses.id),
    ownerId: text("owner_id").references(() => user.id),
    applicationId: uuid("application_id").references(() => applications.id),
    status: inquiryState().notNull().default("new"),
    followUp: date("follow_up"),
    convertedAt: time("converted_at"),
    consentAt: time("consent_at").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.email), index().on(t.status, t.followUp)],
);

export const inquiryEvents = pgTable(
  "inquiry_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    inquiryId: uuid("inquiry_id")
      .notNull()
      .references(() => inquiries.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    note: text().notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.inquiryId, t.createdAt)],
);

export const internProfiles = pgTable("intern_profiles", {
  id: uuid().primaryKey().defaultRandom(),
  userId: text("user_id")
    .notNull()
    .references(() => user.id)
    .unique(),
  internCode: text("intern_code").notNull().unique(),
  name: text().notNull(),
  phone: text().notNull(),
  college: text().notNull(),
  degree: text().notNull(),
  graduationYear: text("graduation_year").notNull(),
  skills: text().notNull(),
  portfolio: text().notNull(),
  createdAt: created(),
});

export const enrollments = pgTable(
  "enrollments",
  {
    id: uuid().primaryKey().defaultRandom(),
    profileId: uuid("profile_id")
      .notNull()
      .references(() => internProfiles.id),
    applicationId: uuid("application_id")
      .notNull()
      .references(() => applications.id)
      .unique(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    curriculumId: uuid("curriculum_id")
      .notNull()
      .references(() => curriculumVersions.id),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    state: enrollmentState().notNull(),
    acknowledgedAt: time("acknowledged_at"),
    createdAt: created(),
  },
  (t) => [index().on(t.batchId, t.state), index().on(t.profileId)],
);

export const enrollmentEvents = pgTable(
  "enrollment_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    detail: jsonb().$type<Record<string, string>>().notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.enrollmentId, t.createdAt)],
);
