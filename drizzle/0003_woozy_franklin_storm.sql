CREATE TYPE "public"."allocation_state" AS ENUM('assigned', 'draft', 'submitted', 'under_review', 'revision', 'accepted');--> statement-breakpoint
CREATE TYPE "public"."assignment_deliverable" AS ENUM('text', 'link', 'file');--> statement-breakpoint
CREATE TYPE "public"."assignment_state" AS ENUM('draft', 'published', 'archived');--> statement-breakpoint
CREATE TYPE "public"."assignment_upload_state" AS ENUM('pending', 'clean', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."attendance_request_kind" AS ENUM('leave', 'correction');--> statement-breakpoint
CREATE TYPE "public"."attendance_request_state" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."attendance_state" AS ENUM('present', 'late', 'pending', 'absent', 'leave');--> statement-breakpoint
CREATE TABLE "assignment_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"assignment_id" uuid NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"status" "allocation_state" DEFAULT 'assigned' NOT NULL,
	"draft" text DEFAULT '' NOT NULL,
	"revision_due_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_allocations_assignment_id_enrollment_id_unique" UNIQUE("assignment_id","enrollment_id")
);
--> statement-breakpoint
CREATE TABLE "assignment_attempts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_id" uuid NOT NULL,
	"upload_id" uuid,
	"number" integer NOT NULL,
	"body" text NOT NULL,
	"late" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_attempts_allocation_id_number_unique" UNIQUE("allocation_id","number"),
	CONSTRAINT "assignment_attempts_upload_id_unique" UNIQUE("upload_id")
);
--> statement-breakpoint
CREATE TABLE "assignment_reviews" (
	"attempt_id" uuid PRIMARY KEY NOT NULL,
	"reviewer_id" text NOT NULL,
	"marks" integer,
	"feedback" text NOT NULL,
	"private_note" text NOT NULL,
	"revision" boolean NOT NULL,
	"published_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "assignment_uploads" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"allocation_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"status" "assignment_upload_state" DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_uploads_object_key_unique" UNIQUE("object_key")
);
--> statement-breakpoint
CREATE TABLE "assignments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"lesson_id" uuid,
	"title" text NOT NULL,
	"instructions" text NOT NULL,
	"difficulty" text NOT NULL,
	"reference_url" text,
	"rubric" text NOT NULL,
	"max_marks" integer NOT NULL,
	"deliverable" "assignment_deliverable" NOT NULL,
	"opens_at" timestamp with time zone NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"allow_late" boolean NOT NULL,
	"attempt_limit" integer NOT NULL,
	"status" "assignment_state" DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "assignment_valid_rules" CHECK ("assignments"."opens_at" < "assignments"."due_at" and "assignments"."max_marks" > 0 and "assignments"."attempt_limit" > 0)
);
--> statement-breakpoint
CREATE TABLE "attendance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"work_date" date NOT NULL,
	"status" "attendance_state" NOT NULL,
	"checked_in_at" timestamp with time zone,
	"checked_out_at" timestamp with time zone,
	"reported_status" "attendance_state",
	CONSTRAINT "attendance_enrollment_id_work_date_unique" UNIQUE("enrollment_id","work_date")
);
--> statement-breakpoint
CREATE TABLE "attendance_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attendance_id" uuid NOT NULL,
	"actor_id" text NOT NULL,
	"previous" "attendance_state",
	"next" "attendance_state" NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_policies" (
	"batch_id" uuid PRIMARY KEY NOT NULL,
	"days" integer[] NOT NULL,
	"open_at" integer NOT NULL,
	"start_at" integer NOT NULL,
	"grace_at" integer NOT NULL,
	"cutoff_at" integer NOT NULL,
	"end_at" integer NOT NULL,
	"holidays" date[] DEFAULT '{}' NOT NULL,
	"checkout" boolean DEFAULT false NOT NULL,
	"verify" boolean DEFAULT false NOT NULL,
	"effective_on" date NOT NULL,
	"finalized_through" date,
	"release_offset" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "attendance_ordered_times" CHECK (0 <= "attendance_policies"."open_at" and "attendance_policies"."open_at" <= "attendance_policies"."start_at" and "attendance_policies"."start_at" <= "attendance_policies"."grace_at" and "attendance_policies"."grace_at" < "attendance_policies"."cutoff_at" and "attendance_policies"."cutoff_at" <= "attendance_policies"."end_at" and "attendance_policies"."end_at" < 1440)
);
--> statement-breakpoint
CREATE TABLE "attendance_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"kind" "attendance_request_kind" NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date NOT NULL,
	"reason" text NOT NULL,
	"status" "attendance_request_state" DEFAULT 'pending' NOT NULL,
	"reviewer_id" text,
	"resolution" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendance_request_dates" CHECK ("attendance_requests"."starts_on" <= "attendance_requests"."ends_on")
);
--> statement-breakpoint
CREATE TABLE "lesson_completions" (
	"enrollment_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"completed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_completions_enrollment_id_lesson_id_pk" PRIMARY KEY("enrollment_id","lesson_id")
);
--> statement-breakpoint
CREATE TABLE "lessons" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"curriculum_id" uuid NOT NULL,
	"week" integer NOT NULL,
	"day" integer NOT NULL,
	"module" text NOT NULL,
	"position" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"objectives" text NOT NULL,
	"resource_url" text,
	"release_day" integer DEFAULT 0 NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	CONSTRAINT "lesson_release_nonnegative" CHECK ("lessons"."release_day" >= 0)
);
--> statement-breakpoint
ALTER TABLE "assignment_allocations" ADD CONSTRAINT "assignment_allocations_assignment_id_assignments_id_fk" FOREIGN KEY ("assignment_id") REFERENCES "public"."assignments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_allocations" ADD CONSTRAINT "assignment_allocations_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_attempts" ADD CONSTRAINT "assignment_attempts_allocation_id_assignment_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."assignment_allocations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_attempts" ADD CONSTRAINT "assignment_attempts_upload_id_assignment_uploads_id_fk" FOREIGN KEY ("upload_id") REFERENCES "public"."assignment_uploads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_reviews" ADD CONSTRAINT "assignment_reviews_attempt_id_assignment_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."assignment_attempts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_reviews" ADD CONSTRAINT "assignment_reviews_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignment_uploads" ADD CONSTRAINT "assignment_uploads_allocation_id_assignment_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."assignment_allocations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance" ADD CONSTRAINT "attendance_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_changes" ADD CONSTRAINT "attendance_changes_attendance_id_attendance_id_fk" FOREIGN KEY ("attendance_id") REFERENCES "public"."attendance"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_changes" ADD CONSTRAINT "attendance_changes_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_policies" ADD CONSTRAINT "attendance_policies_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_requests" ADD CONSTRAINT "attendance_requests_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_requests" ADD CONSTRAINT "attendance_requests_reviewer_id_users_id_fk" FOREIGN KEY ("reviewer_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_completions" ADD CONSTRAINT "lesson_completions_lesson_id_lessons_id_fk" FOREIGN KEY ("lesson_id") REFERENCES "public"."lessons"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_curriculum_id_curriculum_versions_id_fk" FOREIGN KEY ("curriculum_id") REFERENCES "public"."curriculum_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "assignment_allocations_enrollment_id_index" ON "assignment_allocations" USING btree ("enrollment_id");--> statement-breakpoint
CREATE INDEX "assignment_uploads_allocation_id_status_index" ON "assignment_uploads" USING btree ("allocation_id","status");--> statement-breakpoint
CREATE INDEX "assignments_batch_id_status_index" ON "assignments" USING btree ("batch_id","status");--> statement-breakpoint
CREATE INDEX "attendance_work_date_status_index" ON "attendance" USING btree ("work_date","status");--> statement-breakpoint
CREATE INDEX "attendance_changes_attendance_id_created_at_index" ON "attendance_changes" USING btree ("attendance_id","created_at");--> statement-breakpoint
CREATE INDEX "attendance_requests_enrollment_id_status_index" ON "attendance_requests" USING btree ("enrollment_id","status");--> statement-breakpoint
CREATE INDEX "lesson_completions_lesson_id_index" ON "lesson_completions" USING btree ("lesson_id");--> statement-breakpoint
CREATE INDEX "lessons_curriculum_id_week_day_position_index" ON "lessons" USING btree ("curriculum_id","week","day","position");