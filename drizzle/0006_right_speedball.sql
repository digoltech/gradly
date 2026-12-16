CREATE TYPE "public"."announcement_scope" AS ENUM('company', 'course', 'batch');--> statement-breakpoint
CREATE TYPE "public"."closure_decision" AS ENUM('completed', 'extended', 'discontinued', 'terminated');--> statement-breakpoint
CREATE TYPE "public"."issued_document_kind" AS ENUM('offer', 'joining', 'performance', 'completion', 'recommendation', 'certificate');--> statement-breakpoint
CREATE TYPE "public"."hiring_kind" AS ENUM('recommended', 'interviewing', 'offered', 'hired', 'declined');--> statement-breakpoint
CREATE TYPE "public"."recommendation_kind" AS ENUM('complete', 'extend', 'hire', 'discontinue');--> statement-breakpoint
CREATE TABLE "announcement_attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"announcement_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text DEFAULT 'application/pdf' NOT NULL,
	"bytes" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	CONSTRAINT "announcement_attachments_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "announcement_attachment_status" CHECK ("announcement_attachments"."status" in ('pending','clean','rejected'))
);
--> statement-breakpoint
CREATE TABLE "announcement_recipients" (
	"announcement_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "announcement_recipients_announcement_id_user_id_pk" PRIMARY KEY("announcement_id","user_id")
);
--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"scope" "announcement_scope" NOT NULL,
	"course_id" uuid,
	"batch_id" uuid,
	"author_id" text NOT NULL,
	"scheduled_at" timestamp with time zone NOT NULL,
	"draft" boolean DEFAULT false NOT NULL,
	"published_at" timestamp with time zone,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "announcement_target_scope" CHECK (("announcements"."scope"='company' and num_nonnulls("announcements"."course_id","announcements"."batch_id")=0) or
    ("announcements"."scope"='course' and "announcements"."course_id" is not null and "announcements"."batch_id" is null) or
    ("announcements"."scope"='batch' and "announcements"."batch_id" is not null and "announcements"."course_id" is null))
);
--> statement-breakpoint
CREATE TABLE "completion_decisions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"recommendation_id" uuid,
	"scorecard_id" uuid,
	"kind" "closure_decision" NOT NULL,
	"reason" text NOT NULL,
	"recorded_ends_on" date NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "completion_decisions_scorecard_id_unique" UNIQUE("scorecard_id")
);
--> statement-breakpoint
CREATE TABLE "course_rubrics" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"weights" jsonb NOT NULL,
	"rules" jsonb NOT NULL,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "course_rubrics_course_id_version_unique" UNIQUE("course_id","version")
);
--> statement-breakpoint
CREATE TABLE "document_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" "issued_document_kind" NOT NULL,
	"version" integer NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "document_templates_kind_version_unique" UNIQUE("kind","version")
);
--> statement-breakpoint
CREATE TABLE "hiring_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"kind" "hiring_kind" NOT NULL,
	"note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "intern_reflections" (
	"enrollment_id" uuid PRIMARY KEY NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "issued_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"template_id" uuid,
	"decision_id" uuid,
	"replaced_id" uuid,
	"kind" "issued_document_kind" NOT NULL,
	"number" text NOT NULL,
	"object_key" text NOT NULL,
	"snapshot" jsonb NOT NULL,
	"author_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"revoked_by" text,
	"revocation_reason" text,
	CONSTRAINT "issued_documents_number_unique" UNIQUE("number"),
	CONSTRAINT "issued_documents_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "issued_documents_replaced_id_unique" UNIQUE("replaced_id")
);
--> statement-breakpoint
CREATE TABLE "notification_events" (
	"key" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_preferences" (
	"user_id" text PRIMARY KEY NOT NULL,
	"announcements" boolean DEFAULT true NOT NULL,
	"reminders" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "completion_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"kind" "recommendation_kind" NOT NULL,
	"feedback" text NOT NULL,
	"private_note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scorecards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"rubric_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"author_id" text NOT NULL,
	"overall_bps" integer,
	"components" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "scorecards_enrollment_id_version_unique" UNIQUE("enrollment_id","version"),
	CONSTRAINT "scorecard_range" CHECK ("scorecards"."overall_bps" between 0 and 10000)
);
--> statement-breakpoint
CREATE TABLE "weekly_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"author_id" text NOT NULL,
	"week_of" date NOT NULL,
	"conduct" integer,
	"strengths" text NOT NULL,
	"improvements" text NOT NULL,
	"actions" text NOT NULL,
	"private_note" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feedback_conduct_bounds" CHECK ("weekly_feedback"."conduct" between 0 and 100)
);
--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "href" text;--> statement-breakpoint
ALTER TABLE "announcement_attachments" ADD CONSTRAINT "announcement_attachments_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_recipients" ADD CONSTRAINT "announcement_recipients_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcement_recipients" ADD CONSTRAINT "announcement_recipients_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_batch_id_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."batches"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_decisions" ADD CONSTRAINT "completion_decisions_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_decisions" ADD CONSTRAINT "completion_decisions_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_decisions" ADD CONSTRAINT "completion_decisions_recommendation_id_completion_recommendations_id_fk" FOREIGN KEY ("recommendation_id") REFERENCES "public"."completion_recommendations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_decisions" ADD CONSTRAINT "completion_decisions_scorecard_id_scorecards_id_fk" FOREIGN KEY ("scorecard_id") REFERENCES "public"."scorecards"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_rubrics" ADD CONSTRAINT "course_rubrics_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_rubrics" ADD CONSTRAINT "course_rubrics_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_templates" ADD CONSTRAINT "document_templates_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_history" ADD CONSTRAINT "hiring_history_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hiring_history" ADD CONSTRAINT "hiring_history_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "intern_reflections" ADD CONSTRAINT "intern_reflections_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_template_id_document_templates_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."document_templates"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_decision_id_completion_decisions_id_fk" FOREIGN KEY ("decision_id") REFERENCES "public"."completion_decisions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_revoked_by_users_id_fk" FOREIGN KEY ("revoked_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_preferences" ADD CONSTRAINT "notification_preferences_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_recommendations" ADD CONSTRAINT "completion_recommendations_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "completion_recommendations" ADD CONSTRAINT "completion_recommendations_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scorecards" ADD CONSTRAINT "scorecards_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scorecards" ADD CONSTRAINT "scorecards_rubric_id_course_rubrics_id_fk" FOREIGN KEY ("rubric_id") REFERENCES "public"."course_rubrics"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scorecards" ADD CONSTRAINT "scorecards_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_feedback" ADD CONSTRAINT "weekly_feedback_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "weekly_feedback" ADD CONSTRAINT "weekly_feedback_author_id_users_id_fk" FOREIGN KEY ("author_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcement_attachments_announcement_id_index" ON "announcement_attachments" USING btree ("announcement_id");--> statement-breakpoint
CREATE INDEX "announcement_recipients_user_id_index" ON "announcement_recipients" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "announcements_scheduled_at_index" ON "announcements" USING btree ("scheduled_at") WHERE "announcements"."published_at" is null and "announcements"."archived_at" is null;--> statement-breakpoint
CREATE INDEX "completion_decisions_enrollment_id_created_at_index" ON "completion_decisions" USING btree ("enrollment_id","created_at");--> statement-breakpoint
CREATE INDEX "hiring_history_enrollment_id_created_at_index" ON "hiring_history" USING btree ("enrollment_id","created_at");--> statement-breakpoint
CREATE INDEX "issued_documents_enrollment_id_kind_created_at_index" ON "issued_documents" USING btree ("enrollment_id","kind","created_at");--> statement-breakpoint
CREATE INDEX "completion_recommendations_enrollment_id_created_at_index" ON "completion_recommendations" USING btree ("enrollment_id","created_at");--> statement-breakpoint
CREATE INDEX "scorecards_rubric_id_index" ON "scorecards" USING btree ("rubric_id");--> statement-breakpoint
CREATE INDEX "weekly_feedback_enrollment_id_week_of_created_at_index" ON "weekly_feedback" USING btree ("enrollment_id","week_of","created_at");