CREATE TABLE "lesson_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"uploaded_by" text NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text NOT NULL,
	"bytes" integer NOT NULL,
	"draft_lesson_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lesson_resources_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "lesson_resource_valid_status" CHECK ("lesson_resources"."status" in ('pending','clean','rejected'))
);
--> statement-breakpoint
ALTER TABLE "lessons" ADD COLUMN "resource_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_resources" ADD CONSTRAINT "lesson_resources_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "lesson_resources_draft_lesson_id_index" ON "lesson_resources" USING btree ("draft_lesson_id");--> statement-breakpoint
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_resource_id_lesson_resources_id_fk" FOREIGN KEY ("resource_id") REFERENCES "public"."lesson_resources"("id") ON DELETE no action ON UPDATE no action;