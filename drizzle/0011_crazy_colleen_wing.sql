ALTER TABLE "issued_documents" ALTER COLUMN "enrollment_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD COLUMN "alumni_profile_id" uuid;--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_documents_alumni_profile_id_alumni_profiles_id_fk" FOREIGN KEY ("alumni_profile_id") REFERENCES "public"."alumni_profiles"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "issued_documents_alumni_profile_id_kind_created_at_index" ON "issued_documents" USING btree ("alumni_profile_id","kind","created_at");--> statement-breakpoint
ALTER TABLE "issued_documents" ADD CONSTRAINT "issued_document_owner_check" CHECK (num_nonnulls("issued_documents"."enrollment_id", "issued_documents"."alumni_profile_id") = 1);