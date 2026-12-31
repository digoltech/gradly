import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { batches, courses, enrollments } from "./admissions";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").notNull().defaultNow();
export const scoreCategories = [
  "attendance",
  "assignments",
  "assessments",
  "projects",
  "conduct",
] as const;
export type ScoreCategory = (typeof scoreCategories)[number];
export type Weights = Record<ScoreCategory, number>;
export type EligibilityRules = {
  attendance: number;
  curriculum: boolean;
  assignments: boolean;
  assessments: boolean;
  projects: boolean;
  feedback: boolean;
};
export type ScoreSource = { id: string; earned: number; possible: number };
export type ScoreComponent = {
  category: ScoreCategory;
  weight: number;
  percent: number | null;
  expected: number;
  finalized: number;
  sources: ScoreSource[];
};
export const courseRubrics = pgTable(
  "course_rubrics",
  {
    id: uuid().primaryKey().defaultRandom(),
    courseId: uuid("course_id")
      .notNull()
      .references(() => courses.id),
    version: integer().notNull(),
    weights: jsonb().$type<Weights>().notNull(),
    rules: jsonb().$type<EligibilityRules>().notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    createdAt: created(),
  },
  (t) => [unique().on(t.courseId, t.version)],
);
export const weeklyFeedback = pgTable(
  "weekly_feedback",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    weekOf: date("week_of").notNull(),
    conduct: integer(),
    strengths: text().notNull(),
    improvements: text().notNull(),
    actions: text().notNull(),
    privateNote: text("private_note").notNull(),
    createdAt: created(),
  },
  (t) => [
    index().on(t.enrollmentId, t.weekOf, t.createdAt),
    check("feedback_conduct_bounds", sql`${t.conduct} between 0 and 100`),
  ],
);
export const scorecards = pgTable(
  "scorecards",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    rubricId: uuid("rubric_id")
      .notNull()
      .references(() => courseRubrics.id),
    version: integer().notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    overallBps: integer("overall_bps"),
    components: jsonb().$type<ScoreComponent[]>().notNull(),
    createdAt: created(),
  },
  (t) => [
    unique().on(t.enrollmentId, t.version),
    index().on(t.rubricId),
    check("scorecard_range", sql`${t.overallBps} between 0 and 10000`),
  ],
);
export const recommendationKind = pgEnum("recommendation_kind", [
  "complete",
  "extend",
  "hire",
  "discontinue",
]);
export const recommendations = pgTable(
  "completion_recommendations",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    kind: recommendationKind().notNull(),
    feedback: text().notNull(),
    privateNote: text("private_note").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.enrollmentId, t.createdAt)],
);
export const closureDecision = pgEnum("closure_decision", [
  "completed",
  "extended",
  "discontinued",
  "terminated",
]);
export const completionDecisions = pgTable(
  "completion_decisions",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    recommendationId: uuid("recommendation_id").references(
      () => recommendations.id,
    ),
    scorecardId: uuid("scorecard_id").references(() => scorecards.id),
    kind: closureDecision().notNull(),
    reason: text().notNull(),
    recordedEndsOn: date("recorded_ends_on").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.enrollmentId, t.createdAt), unique().on(t.scorecardId)],
);
export const internReflections = pgTable("intern_reflections", {
  enrollmentId: uuid("enrollment_id")
    .primaryKey()
    .references(() => enrollments.id),
  body: text().notNull(),
  createdAt: created(),
});
export const hiringKind = pgEnum("hiring_kind", [
  "recommended",
  "interviewing",
  "offered",
  "hired",
  "declined",
]);
export const hiringHistory = pgTable(
  "hiring_history",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    kind: hiringKind().notNull(),
    note: text().notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.enrollmentId, t.createdAt)],
);
export const documentKind = pgEnum("issued_document_kind", [
  "offer",
  "joining",
  "performance",
  "completion",
  "recommendation",
  "certificate",
  "loi",
  "nda",
]);
export const documentTemplates = pgTable(
  "document_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    kind: documentKind().notNull(),
    version: integer().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    createdAt: created(),
  },
  (t) => [unique().on(t.kind, t.version)],
);
export const issuedDocuments = pgTable(
  "issued_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id").references(() => enrollments.id),
    alumniProfileId: uuid("alumni_profile_id").references(
      () => alumniProfiles.id,
    ),
    templateId: uuid("template_id").references(() => documentTemplates.id),
    decisionId: uuid("decision_id").references(() => completionDecisions.id),
    replacedId: uuid("replaced_id"),
    kind: documentKind().notNull(),
    number: text().notNull().unique(),
    objectKey: text("object_key").notNull().unique(),
    snapshot: jsonb().$type<Record<string, string>>().notNull(),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    createdAt: created(),
    revokedAt: time("revoked_at"),
    revokedBy: text("revoked_by").references(() => user.id),
    revocationReason: text("revocation_reason"),
  },
  (t) => [
    index().on(t.enrollmentId, t.kind, t.createdAt),
    index().on(t.alumniProfileId, t.kind, t.createdAt),
    unique().on(t.replacedId),
    check(
      "issued_document_owner_check",
      sql`num_nonnulls(${t.enrollmentId}, ${t.alumniProfileId}) = 1`,
    ),
  ],
);
export const announcementScope = pgEnum("announcement_scope", [
  "company",
  "course",
  "batch",
]);
export const announcements = pgTable(
  "announcements",
  {
    id: uuid().primaryKey().defaultRandom(),
    title: text().notNull(),
    body: text().notNull(),
    scope: announcementScope().notNull(),
    courseId: uuid("course_id").references(() => courses.id),
    batchId: uuid("batch_id").references(() => batches.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    scheduledAt: time("scheduled_at").notNull(),
    draft: boolean().notNull().default(false),
    publishedAt: time("published_at"),
    archivedAt: time("archived_at"),
    createdAt: created(),
  },
  (t) => [
    index()
      .on(t.scheduledAt)
      .where(sql`${t.publishedAt} is null and ${t.archivedAt} is null`),
    check(
      "announcement_target_scope",
      sql`(${t.scope}='company' and num_nonnulls(${t.courseId},${t.batchId})=0) or
    (${t.scope}='course' and ${t.courseId} is not null and ${t.batchId} is null) or
    (${t.scope}='batch' and ${t.batchId} is not null and ${t.courseId} is null)`,
    ),
  ],
);
export const announcementRecipients = pgTable(
  "announcement_recipients",
  {
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id),
    userId: text("user_id")
      .notNull()
      .references(() => user.id),
  },
  (t) => [
    primaryKey({ columns: [t.announcementId, t.userId] }),
    index().on(t.userId),
  ],
);
export const announcementAttachments = pgTable(
  "announcement_attachments",
  {
    id: uuid().primaryKey().defaultRandom(),
    announcementId: uuid("announcement_id")
      .notNull()
      .references(() => announcements.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull().default("application/pdf"),
    bytes: integer().notNull(),
    status: text()
      .$type<"pending" | "clean" | "rejected">()
      .notNull()
      .default("pending"),
    expiresAt: time("expires_at").notNull(),
  },
  (t) => [
    index().on(t.announcementId),
    check(
      "announcement_attachment_status",
      sql`${t.status} in ('pending','clean','rejected')`,
    ),
  ],
);
export const notificationPreferences = pgTable("notification_preferences", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  announcements: boolean().notNull().default(true),
  reminders: boolean().notNull().default(true),
});
export const notificationEvents = pgTable("notification_events", {
  key: text().primaryKey(),
  createdAt: created(),
});

export const collegeDocuments = pgTable(
  "college_documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull().default("application/pdf"),
    bytes: integer().notNull(),
    status: text()
      .$type<"pending" | "clean" | "rejected">()
      .notNull()
      .default("pending"),
    expiresAt: time("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [
    index().on(t.enrollmentId, t.status),
    check(
      "college_document_status",
      sql`${t.status} in ('pending','clean','rejected')`,
    ),
  ],
);

export const alumniProfiles = pgTable(
  "alumni_profiles",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    phone: text().notNull(),
    program: text().notNull().default(""),
    courseId: uuid("course_id").references(() => courses.id, {
      onDelete: "set null",
    }),
    batch: text().notNull().default(""),
    internshipYear: integer("internship_year"),
    college: text().notNull().default(""),
    degree: text().notNull().default(""),
    step: integer().notNull().default(1),
    completedAt: time("completed_at"),
    createdAt: created(),
    updatedAt: time("updated_at").notNull().defaultNow(),
  },
  (t) => [
    index().on(t.internshipYear),
    check("alumni_step_bounds", sql`${t.step} between 1 and 2`),
    check(
      "alumni_internship_year_bounds",
      sql`${t.internshipYear} is null or ${t.internshipYear} between 1990 and 2100`,
    ),
  ],
);
