CREATE TABLE "alumni_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"phone" text NOT NULL,
	"program" text DEFAULT '' NOT NULL,
	"course_id" uuid,
	"internship_year" integer,
	"college" text DEFAULT '' NOT NULL,
	"degree" text DEFAULT '' NOT NULL,
	"step" integer DEFAULT 1 NOT NULL,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "alumni_profiles_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "alumni_step_bounds" CHECK ("alumni_profiles"."step" between 1 and 2),
	CONSTRAINT "alumni_internship_year_bounds" CHECK ("alumni_profiles"."internship_year" is null or "alumni_profiles"."internship_year" between 1990 and 2100)
);
--> statement-breakpoint
ALTER TABLE "alumni_profiles" ADD CONSTRAINT "alumni_profiles_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alumni_profiles" ADD CONSTRAINT "alumni_profiles_course_id_courses_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."courses"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "alumni_profiles_internship_year_index" ON "alumni_profiles" USING btree ("internship_year");