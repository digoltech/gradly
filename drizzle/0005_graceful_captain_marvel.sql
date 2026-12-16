CREATE TYPE "public"."project_activity_kind" AS ENUM('update', 'blocker', 'comment', 'milestone', 'submission', 'review');--> statement-breakpoint
CREATE TYPE "public"."assessment_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."exam_attempt_state" AS ENUM('in_progress', 'submitted', 'expired');--> statement-breakpoint
CREATE TYPE "public"."milestone_state" AS ENUM('pending', 'in_progress', 'completed');--> statement-breakpoint
CREATE TYPE "public"."project_state" AS ENUM('draft', 'assigned', 'in_progress', 'submitted', 'revision_requested', 'completed', 'archived');--> statement-breakpoint
CREATE TYPE "public"."question_type" AS ENUM('mcq', 'descriptive', 'debugging', 'coding', 'practical', 'viva');--> statement-breakpoint
CREATE TABLE "assessment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assessment_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	CONSTRAINT "assessment_allocations_assessment_id_enrollment_id_unique" UNIQUE("assessment_id","enrollment_id")
);
--> statement-breakpoint
CREATE TABLE "assessment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"state" "exam_attempt_state" DEFAULT 'in_progress' NOT NULL,
	"objective_marks" integer,
	"answers" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"answer_version" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "assessment_attempts_allocation_id_number_unique" UNIQUE("allocation_id","number")
);
--> statement-breakpoint
CREATE TABLE "assessment_blueprint" (
	"assessment_id" uuid NOT NULL,
	"question_id" uuid NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "assessment_blueprint_assessment_id_question_id_pk" PRIMARY KEY("assessment_id","question_id"),
	CONSTRAINT "assessment_blueprint_assessment_id_position_unique" UNIQUE("assessment_id","position")
);
--> statement-breakpoint
CREATE TABLE "assessment_results" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"reviewer_id" text NOT NULL,
	"manual" jsonb NOT NULL,
	"total" integer NOT NULL,
	"feedback" text NOT NULL,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"closes_at" timestamp with time zone NOT NULL,
	"duration_minutes" integer NOT NULL,
	"attempt_limit" integer NOT NULL,
	"pass_mark" integer NOT NULL,
	"max_marks" integer NOT NULL,
	"state" "assessment_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_window_and_marks" CHECK (
  "assessments"."opens_at"<"assessments"."closes_at" and "assessments"."duration_minutes">0 and "assessments"."attempt_limit">0 and "assessments"."pass_mark" between 0 and "assessments"."max_marks"
)
);
--> statement-breakpoint
CREATE TABLE "project_activity" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"kind" "project_activity_kind" NOT NULL,
	"body" text NOT NULL,
	"link" text,
	"resolved_at" timestamp with time zone,
	"resolution" text,
	"resolved_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"submitted_by" text NOT NULL,
	"number" integer NOT NULL,
	"note" text NOT NULL,
	"links" jsonb NOT NULL,
	"file_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_attempts_project_id_number_unique" UNIQUE("project_id","number")
);
--> statement-breakpoint
CREATE TABLE "project_evaluations" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"reviewer_id" text NOT NULL,
	"demo_at" timestamp with time zone,
	"demo_record" text NOT NULL,
	"rubric" jsonb NOT NULL,
	"marks" integer NOT NULL,
	"feedback" text NOT NULL,
	"private_note" text NOT NULL,
	"contributions" jsonb NOT NULL,
	"revision_by" date,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_members" (
	"project_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"responsibility" text NOT NULL,
	CONSTRAINT "project_members_project_id_enrollment_id_pk" PRIMARY KEY("project_id","enrollment_id")
);
--> statement-breakpoint
CREATE TABLE "project_milestones" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"owner_id" uuid,
	"title" text NOT NULL,
	"due_on" date NOT NULL,
	"position" integer NOT NULL,
	"state" "milestone_state" DEFAULT 'pending' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "project_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_by" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"goals" text NOT NULL,
	"stack" text NOT NULL,
	"difficulty" text NOT NULL,
	"references" text NOT NULL,
	"deliverables" text NOT NULL,
	"require_file" boolean NOT NULL,
	"require_link" boolean NOT NULL,
	"milestones" jsonb NOT NULL,
	"rubric" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_templates_series_id_version_unique" UNIQUE("series_id","version")
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"template_id" uuid NOT NULL,
	"batch_id" uuid NOT NULL,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"starts_on" date NOT NULL,
	"due_on" date NOT NULL,
	"state" "project_state" DEFAULT 'draft' NOT NULL,
	"revision_due_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_date_order" CHECK ("projects"."starts_on" <= "projects"."due_on")
);
--> statement-breakpoint
CREATE TABLE "assessment_questions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"series_id" uuid DEFAULT gen_random_uuid() NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"batch_id" uuid NOT NULL,
	"created_by" text NOT NULL,
	"kind" "question_type" NOT NULL,
	"prompt" text NOT NULL,
	"choices" jsonb NOT NULL,
	"correct_choice" integer,
	"rubric" text NOT NULL,
	"max_marks" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assessment_questions_series_id_version_unique" UNIQUE("series_id","version"),
	CONSTRAINT "assessment_question_positive" CHECK ("assessment_questions"."max_marks">0)
);
--> statement-breakpoint
CREATE TABLE "work_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid,
	"attempt_id" uuid,
	"uploaded_by" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_files_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "work_file_entity" CHECK (num_nonnulls("work_files"."project_id","work_files"."attempt_id") = 1),
	CONSTRAINT "work_file_status" CHECK ("work_files"."status" in ('pending','clean','rejected'))
);
--> statement-breakpoint
ALTER TABLE "assessment_allocations" ADD CONSTRAINT "assessment_allocations_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_allocations" ADD CONSTRAINT "assessment_allocations_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_attempts" ADD CONSTRAINT "assessment_attempts_allocation_id_assessment_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."assessment_allocations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_blueprint" ADD CONSTRAINT "assessment_blueprint_assessment_id_assessments_id_fk" FOREIGN KEY ("assessment_id") REFERENCES "public"."assessments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_blueprint" ADD CONSTRAINT "assessment_blueprint_question_id_assessment_questions_id_fk" FOREIGN KEY ("question_id") REFERENCES "public"."assessment_questions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_attempt_id_assessment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."assessment_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_results" ADD CONSTRAINT "assessment_results_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_activity" ADD CONSTRAINT "project_activity_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_activity" ADD CONSTRAINT "project_activity_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_activity" ADD CONSTRAINT "project_activity_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_attempts" ADD CONSTRAINT "project_attempts_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_attempts" ADD CONSTRAINT "project_attempts_submitted_by_users_id_fk" FOREIGN KEY ("submitted_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_evaluations" ADD CONSTRAINT "project_evaluations_attempt_id_project_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."project_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_evaluations" ADD CONSTRAINT "project_evaluations_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_members" ADD CONSTRAINT "project_members_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_milestones" ADD CONSTRAINT "project_milestones_owner_id_enrollments_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_templates" ADD CONSTRAINT "project_templates_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_template_id_project_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."project_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assessment_questions" ADD CONSTRAINT "assessment_questions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_files" ADD CONSTRAINT "work_files_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_files" ADD CONSTRAINT "work_files_attempt_id_assessment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."assessment_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_files" ADD CONSTRAINT "work_files_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assessment_allocations_enrollment_id_index" ON "assessment_allocations" USING btree ("enrollment_id");--> statement-breakpoint
CREATE INDEX "assessment_attempts_state_deadline_index" ON "assessment_attempts" USING btree ("state","deadline");--> statement-breakpoint
CREATE INDEX "assessments_batch_id_state_index" ON "assessments" USING btree ("batch_id","state");--> statement-breakpoint
CREATE INDEX "project_activity_project_id_created_at_index" ON "project_activity" USING btree ("project_id","created_at");--> statement-breakpoint
CREATE INDEX "project_members_enrollment_id_index" ON "project_members" USING btree ("enrollment_id");--> statement-breakpoint
CREATE INDEX "project_milestones_project_id_position_index" ON "project_milestones" USING btree ("project_id","position");--> statement-breakpoint
CREATE INDEX "project_templates_name_index" ON "project_templates" USING btree ("name");--> statement-breakpoint
CREATE INDEX "projects_batch_id_state_index" ON "projects" USING btree ("batch_id","state");--> statement-breakpoint
CREATE INDEX "assessment_questions_batch_id_index" ON "assessment_questions" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "work_files_project_id_status_index" ON "work_files" USING btree ("project_id","status");--> statement-breakpoint
CREATE INDEX "work_files_attempt_id_status_index" ON "work_files" USING btree ("attempt_id","status");