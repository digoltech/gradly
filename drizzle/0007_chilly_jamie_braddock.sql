CREATE TABLE "college_documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"enrollment_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"file_name" text NOT NULL,
	"content_type" text DEFAULT 'application/pdf' NOT NULL,
	"bytes" integer NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "college_documents_object_key_unique" UNIQUE("object_key"),
	CONSTRAINT "college_document_status" CHECK ("college_documents"."status" in ('pending','clean','rejected'))
);
--> statement-breakpoint
ALTER TABLE "college_documents" ADD CONSTRAINT "college_documents_enrollment_id_enrollments_id_fk" FOREIGN KEY ("enrollment_id") REFERENCES "public"."enrollments"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "college_documents_enrollment_id_status_index" ON "college_documents" USING btree ("enrollment_id","status");