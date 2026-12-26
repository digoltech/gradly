import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { batches, curriculumVersions, enrollments } from "./admissions";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").notNull().defaultNow();

export const lessonResources = pgTable(
  "lesson_resources",
  {
    id: uuid().primaryKey().defaultRandom(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    bytes: integer().notNull(),
    draftLessonId: uuid("draft_lesson_id").notNull(),
    expiresAt: time("expires_at").notNull(),
    status: text()
      .$type<"pending" | "clean" | "rejected">()
      .notNull()
      .default("pending"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.draftLessonId),
    check(
      "lesson_resource_valid_status",
      sql`${t.status} in ('pending','clean','rejected')`,
    ),
  ],
);

export const lessons = pgTable(
  "lessons",
  {
    id: uuid().primaryKey().defaultRandom(),
    curriculumId: uuid("curriculum_id")
      .notNull()
      .references(() => curriculumVersions.id),
    week: integer().notNull(),
    day: integer().notNull(),
    module: text().notNull(),
    position: integer().notNull(),
    title: text().notNull(),
    body: text().notNull(),
    objectives: text().notNull(),
    resourceUrl: text("resource_url"),
    resourceId: uuid("resource_id").references(() => lessonResources.id),
    releaseDay: integer("release_day").notNull().default(0),
    required: boolean().notNull().default(true),
  },
  (t) => [
    index().on(t.curriculumId, t.week, t.day, t.position),
    check("lesson_release_nonnegative", sql`${t.releaseDay} >= 0`),
  ],
);

export const lessonCompletions = pgTable(
  "lesson_completions",
  {
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    lessonId: uuid("lesson_id")
      .notNull()
      .references(() => lessons.id),
    completedAt: time("completed_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.enrollmentId, t.lessonId] }),
    index().on(t.lessonId),
  ],
);

export const attendanceState = pgEnum("attendance_state", [
  "present",
  "late",
  "pending",
  "absent",
  "leave",
]);
export const attendanceRequestState = pgEnum("attendance_request_state", [
  "pending",
  "approved",
  "rejected",
]);
export const attendanceRequestKind = pgEnum("attendance_request_kind", [
  "leave",
  "correction",
]);

export const attendancePolicies = pgTable(
  "attendance_policies",
  {
    batchId: uuid("batch_id")
      .primaryKey()
      .references(() => batches.id),
    days: integer().array().notNull(),
    openAt: integer("open_at").notNull(),
    startAt: integer("start_at").notNull(),
    graceAt: integer("grace_at").notNull(),
    cutoffAt: integer("cutoff_at").notNull(),
    endAt: integer("end_at").notNull(),
    holidays: date()
      .array()
      .notNull()
      .default(sql`'{}'`),
    checkout: boolean().notNull().default(false),
    verify: boolean().notNull().default(false),
    effectiveOn: date("effective_on").notNull(),
    finalizedThrough: date("finalized_through"),
    releaseOffset: integer("release_offset").notNull().default(0),
  },
  (t) => [
    check(
      "attendance_ordered_times",
      sql`0 <= ${t.openAt} and ${t.openAt} <= ${t.startAt} and ${t.startAt} <= ${t.graceAt} and ${t.graceAt} < ${t.cutoffAt} and ${t.cutoffAt} <= ${t.endAt} and ${t.endAt} < 1440`,
    ),
  ],
);

export const attendance = pgTable(
  "attendance",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    workDate: date("work_date").notNull(),
    status: attendanceState().notNull(),
    checkedInAt: time("checked_in_at"),
    checkedOutAt: time("checked_out_at"),
    reportedStatus: attendanceState("reported_status"),
  },
  (t) => [
    unique().on(t.enrollmentId, t.workDate),
    index().on(t.workDate, t.status),
  ],
);

export const attendanceRequests = pgTable(
  "attendance_requests",
  {
    id: uuid().primaryKey().defaultRandom(),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    kind: attendanceRequestKind().notNull(),
    startsOn: date("starts_on").notNull(),
    endsOn: date("ends_on").notNull(),
    reason: text().notNull(),
    status: attendanceRequestState().notNull().default("pending"),
    reviewerId: text("reviewer_id").references(() => user.id),
    resolution: text(),
    reviewedAt: time("reviewed_at"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.enrollmentId, t.status),
    check("attendance_request_dates", sql`${t.startsOn} <= ${t.endsOn}`),
  ],
);

export const attendanceChanges = pgTable(
  "attendance_changes",
  {
    id: uuid().primaryKey().defaultRandom(),
    attendanceId: uuid("attendance_id")
      .notNull()
      .references(() => attendance.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    previous: attendanceState(),
    next: attendanceState().notNull(),
    reason: text().notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.attendanceId, t.createdAt)],
);

export const assignmentState = pgEnum("assignment_state", [
  "draft",
  "published",
  "archived",
]);
export const allocationState = pgEnum("allocation_state", [
  "assigned",
  "draft",
  "submitted",
  "under_review",
  "revision",
  "accepted",
]);
export const assignmentUploadState = pgEnum("assignment_upload_state", [
  "pending",
  "clean",
  "rejected",
]);
export const assignmentDeliverable = pgEnum("assignment_deliverable", [
  "text",
  "link",
  "file",
]);

export const assignments = pgTable(
  "assignments",
  {
    id: uuid().primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    authorId: text("author_id")
      .notNull()
      .references(() => user.id),
    lessonId: uuid("lesson_id").references(() => lessons.id),
    title: text().notNull(),
    instructions: text().notNull(),
    difficulty: text().notNull(),
    referenceUrl: text("reference_url"),
    rubric: text().notNull(),
    maxMarks: integer("max_marks").notNull(),
    deliverable: assignmentDeliverable().notNull(),
    opensAt: time("opens_at").notNull(),
    dueAt: time("due_at").notNull(),
    allowLate: boolean("allow_late").notNull(),
    attemptLimit: integer("attempt_limit").notNull(),
    status: assignmentState().notNull().default("draft"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.batchId, t.status),
    check(
      "assignment_valid_rules",
      sql`${t.opensAt} < ${t.dueAt} and ${t.maxMarks} > 0 and ${t.attemptLimit} > 0`,
    ),
  ],
);

export const allocations = pgTable(
  "assignment_allocations",
  {
    id: uuid().primaryKey().defaultRandom(),
    assignmentId: uuid("assignment_id")
      .notNull()
      .references(() => assignments.id),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    status: allocationState().notNull().default("assigned"),
    draft: text().notNull().default(""),
    revisionDueAt: time("revision_due_at"),
    createdAt: created(),
  },
  (t) => [
    unique().on(t.assignmentId, t.enrollmentId),
    index().on(t.enrollmentId),
  ],
);

export const assignmentUploads = pgTable(
  "assignment_uploads",
  {
    id: uuid().primaryKey().defaultRandom(),
    allocationId: uuid("allocation_id")
      .notNull()
      .references(() => allocations.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    bytes: integer().notNull(),
    status: assignmentUploadState().notNull().default("pending"),
    expiresAt: time("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [index().on(t.allocationId, t.status)],
);

export const assignmentAttempts = pgTable(
  "assignment_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    allocationId: uuid("allocation_id")
      .notNull()
      .references(() => allocations.id),
    uploadId: uuid("upload_id").references(() => assignmentUploads.id),
    number: integer().notNull(),
    body: text().notNull(),
    late: boolean().notNull(),
    createdAt: created(),
  },
  (t) => [unique().on(t.allocationId, t.number), unique().on(t.uploadId)],
);

export const assignmentReviews = pgTable("assignment_reviews", {
  attemptId: uuid("attempt_id")
    .primaryKey()
    .references(() => assignmentAttempts.id),
  reviewerId: text("reviewer_id")
    .notNull()
    .references(() => user.id),
  marks: integer(),
  feedback: text().notNull(),
  privateNote: text("private_note").notNull(),
  revision: boolean().notNull(),
  publishedAt: time("published_at"),
  updatedAt: time("updated_at").notNull().defaultNow(),
});
