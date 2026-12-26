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
import { batches, enrollments } from "./admissions";
import { user } from "./auth";

const time = (name: string) => timestamp(name, { withTimezone: true });
const created = () => time("created_at").notNull().defaultNow();

export const projectState = pgEnum("project_state", [
  "draft",
  "assigned",
  "in_progress",
  "submitted",
  "revision_requested",
  "completed",
  "archived",
]);
export const milestoneState = pgEnum("milestone_state", [
  "pending",
  "in_progress",
  "completed",
]);
export const activityKind = pgEnum("project_activity_kind", [
  "update",
  "blocker",
  "comment",
  "milestone",
  "submission",
  "review",
]);
export type RubricItem = { label: string; max: number };
export type RubricMark = { label: string; points: number };
export type TemplateMilestone = { title: string; offset: number };
export const projectTemplates = pgTable(
  "project_templates",
  {
    id: uuid().primaryKey().defaultRandom(),
    seriesId: uuid("series_id").notNull().defaultRandom(),
    version: integer().notNull().default(1),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    name: text().notNull(),
    category: text().notNull(),
    description: text().notNull(),
    goals: text().notNull(),
    stack: text().notNull(),
    difficulty: text().notNull(),
    references: text().notNull(),
    deliverables: text().notNull(),
    requireFile: boolean("require_file").notNull(),
    requireLink: boolean("require_link").notNull(),
    milestones: jsonb().$type<TemplateMilestone[]>().notNull(),
    rubric: jsonb().$type<RubricItem[]>().notNull(),
    createdAt: created(),
  },
  (t) => [unique().on(t.seriesId, t.version), index().on(t.name)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid().primaryKey().defaultRandom(),
    templateId: uuid("template_id")
      .notNull()
      .references(() => projectTemplates.id),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    title: text().notNull(),
    instructions: text().notNull(),
    startsOn: date("starts_on").notNull(),
    dueOn: date("due_on").notNull(),
    state: projectState().notNull().default("draft"),
    revisionDueOn: date("revision_due_on"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.batchId, t.state),
    check("project_date_order", sql`${t.startsOn} <= ${t.dueOn}`),
  ],
);

export const projectMembers = pgTable(
  "project_members",
  {
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
    responsibility: text().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.projectId, t.enrollmentId] }),
    index().on(t.enrollmentId),
  ],
);

export const projectMilestones = pgTable(
  "project_milestones",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    ownerId: uuid("owner_id").references(() => enrollments.id),
    title: text().notNull(),
    dueOn: date("due_on").notNull(),
    position: integer().notNull(),
    state: milestoneState().notNull().default("pending"),
  },
  (t) => [index().on(t.projectId, t.position)],
);

export const projectActivity = pgTable(
  "project_activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id),
    kind: activityKind().notNull(),
    body: text().notNull(),
    link: text(),
    resolvedAt: time("resolved_at"),
    resolution: text(),
    resolvedBy: text("resolved_by").references(() => user.id),
    createdAt: created(),
  },
  (t) => [index().on(t.projectId, t.createdAt)],
);

export const projectAttempts = pgTable(
  "project_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id),
    submittedBy: text("submitted_by")
      .notNull()
      .references(() => user.id),
    number: integer().notNull(),
    note: text().notNull(),
    links: jsonb().$type<string[]>().notNull(),
    fileIds: jsonb("file_ids").$type<string[]>().notNull(),
    createdAt: created(),
  },
  (t) => [unique().on(t.projectId, t.number)],
);

export type Contribution = {
  enrollmentId: string;
  points: number;
  feedback: string;
};
export const projectEvaluations = pgTable("project_evaluations", {
  attemptId: uuid("attempt_id")
    .primaryKey()
    .references(() => projectAttempts.id),
  reviewerId: text("reviewer_id")
    .notNull()
    .references(() => user.id),
  demoAt: time("demo_at"),
  demoRecord: text("demo_record").notNull(),
  rubric: jsonb().$type<RubricMark[]>().notNull(),
  marks: integer().notNull(),
  feedback: text().notNull(),
  privateNote: text("private_note").notNull(),
  contributions: jsonb().$type<Contribution[]>().notNull(),
  revisionBy: date("revision_by"),
  publishedAt: time("published_at"),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const questionType = pgEnum("question_type", [
  "mcq",
  "descriptive",
  "debugging",
  "coding",
  "practical",
  "viva",
]);
export const assessmentState = pgEnum("assessment_state", [
  "draft",
  "published",
  "archived",
]);
export const examAttemptState = pgEnum("exam_attempt_state", [
  "in_progress",
  "submitted",
  "expired",
]);
export const questions = pgTable(
  "assessment_questions",
  {
    id: uuid().primaryKey().defaultRandom(),
    seriesId: uuid("series_id").notNull().defaultRandom(),
    version: integer().notNull().default(1),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    createdBy: text("created_by")
      .notNull()
      .references(() => user.id),
    kind: questionType().notNull(),
    prompt: text().notNull(),
    choices: jsonb().$type<string[]>().notNull(),
    correctChoice: integer("correct_choice"),
    rubric: text().notNull(),
    maxMarks: integer("max_marks").notNull(),
    createdAt: created(),
  },
  (t) => [
    unique().on(t.seriesId, t.version),
    index().on(t.batchId),
    check("assessment_question_positive", sql`${t.maxMarks}>0`),
  ],
);

export const assessments = pgTable(
  "assessments",
  {
    id: uuid().primaryKey().defaultRandom(),
    batchId: uuid("batch_id")
      .notNull()
      .references(() => batches.id),
    title: text().notNull(),
    instructions: text().notNull(),
    opensAt: time("opens_at").notNull(),
    closesAt: time("closes_at").notNull(),
    duration: integer("duration_minutes").notNull(),
    attemptLimit: integer("attempt_limit").notNull(),
    passMark: integer("pass_mark").notNull(),
    maxMarks: integer("max_marks").notNull(),
    state: assessmentState().notNull().default("draft"),
    createdAt: created(),
  },
  (t) => [
    index().on(t.batchId, t.state),
    check(
      "assessment_window_and_marks",
      sql`
  ${t.opensAt}<${t.closesAt} and ${t.duration}>0 and ${t.attemptLimit}>0 and ${t.passMark} between 0 and ${t.maxMarks}
`,
    ),
  ],
);

export const assessmentBlueprint = pgTable(
  "assessment_blueprint",
  {
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id),
    questionId: uuid("question_id")
      .notNull()
      .references(() => questions.id),
    position: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.assessmentId, t.questionId] }),
    unique().on(t.assessmentId, t.position),
  ],
);

export const assessmentAllocations = pgTable(
  "assessment_allocations",
  {
    id: uuid().primaryKey().defaultRandom(),
    assessmentId: uuid("assessment_id")
      .notNull()
      .references(() => assessments.id),
    enrollmentId: uuid("enrollment_id")
      .notNull()
      .references(() => enrollments.id),
  },
  (t) => [
    unique().on(t.assessmentId, t.enrollmentId),
    index().on(t.enrollmentId),
  ],
);

export type ExamAnswer = { value: string; fileId?: string };
export const assessmentAttempts = pgTable(
  "assessment_attempts",
  {
    id: uuid().primaryKey().defaultRandom(),
    allocationId: uuid("allocation_id")
      .notNull()
      .references(() => assessmentAllocations.id),
    number: integer().notNull(),
    deadline: time("deadline").notNull(),
    endedAt: time("ended_at"),
    createdAt: created(),
    state: examAttemptState().notNull().default("in_progress"),
    objectiveMarks: integer("objective_marks"),
    answers: jsonb().$type<Record<string, ExamAnswer>>().notNull().default({}),
    answerVersion: integer("answer_version").notNull().default(0),
  },
  (t) => [
    unique().on(t.allocationId, t.number),
    index().on(t.state, t.deadline),
  ],
);

export type ManualMark = {
  questionId: string;
  marks: number;
  feedback: string;
};
export const assessmentResults = pgTable("assessment_results", {
  attemptId: uuid("attempt_id")
    .primaryKey()
    .references(() => assessmentAttempts.id),
  reviewerId: text("reviewer_id")
    .notNull()
    .references(() => user.id),
  manual: jsonb().$type<ManualMark[]>().notNull(),
  total: integer().notNull(),
  feedback: text().notNull(),
  publishedAt: time("published_at"),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

export const workFiles = pgTable(
  "work_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    projectId: uuid("project_id").references(() => projects.id),
    attemptId: uuid("attempt_id").references(() => assessmentAttempts.id),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    objectKey: text("object_key").notNull().unique(),
    fileName: text("file_name").notNull(),
    contentType: text("content_type").notNull(),
    bytes: integer().notNull(),
    status: text()
      .$type<"pending" | "clean" | "rejected">()
      .notNull()
      .default("pending"),
    expiresAt: time("expires_at").notNull(),
    createdAt: created(),
  },
  (t) => [
    index().on(t.projectId, t.status),
    index().on(t.attemptId, t.status),
    check(
      "work_file_entity",
      sql`num_nonnulls(${t.projectId},${t.attemptId}) = 1`,
    ),
    check(
      "work_file_status",
      sql`${t.status} in ('pending','clean','rejected')`,
    ),
  ],
);
