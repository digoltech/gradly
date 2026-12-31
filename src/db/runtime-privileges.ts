import { sql } from "drizzle-orm";
import type { GradmyDb } from "./runtime";

const tablesByPrivilege = {
  "SELECT, INSERT, UPDATE": [
    "users",
    "staff_invitations",
    "organization_settings",
    "email_outbox",
    "notifications",
    "courses",
    "curriculum_versions",
    "batches",
    "colleges",
    "applications",
    "admission_documents",
    "inquiries",
    "intern_profiles",
    "enrollments",
    "attendance_policies",
    "attendance",
    "attendance_requests",
    "assignments",
    "assignment_allocations",
    "assignment_uploads",
    "assignment_reviews",
    "lesson_resources",
    "projects",
    "project_milestones",
    "project_activity",
    "project_evaluations",
    "assessments",
    "assessment_attempts",
    "assessment_results",
    "work_files",
    "issued_documents",
    "announcements",
    "notification_preferences",
    "announcement_attachments",
    "college_documents",
    "alumni_profiles",
  ],
  "SELECT, INSERT, DELETE": ["role_grants"],
  "SELECT, INSERT, UPDATE, DELETE": [
    "sessions",
    "accounts",
    "verifications",
    "two_factors",
    "auth_rate_limits",
    "lessons",
    "assessment_blueprint",
  ],
  "SELECT, INSERT": [
    "audit_events",
    "registration_forms",
    "application_revisions",
    "application_decisions",
    "inquiry_events",
    "enrollment_events",
    "lesson_completions",
    "attendance_changes",
    "assignment_attempts",
    "project_templates",
    "project_members",
    "project_attempts",
    "assessment_questions",
    "assessment_allocations",
    "course_rubrics",
    "weekly_feedback",
    "scorecards",
    "completion_recommendations",
    "completion_decisions",
    "intern_reflections",
    "hiring_history",
    "document_templates",
    "notification_events",
    "announcement_recipients",
  ],
} as const;

export async function grantRuntimePrivileges(db: GradmyDb, role: string) {
  const identifier = sql.identifier(role);
  await db.transaction(async (tx) => {
    await tx.execute(sql`GRANT USAGE ON SCHEMA public TO ${identifier}`);
    for (const [privileges, tableNames] of Object.entries(tablesByPrivilege)) {
      const tableList = sql.join(
        tableNames.map((table) => sql`public.${sql.identifier(table)}`),
        sql`, `,
      );
      await tx.execute(
        sql`GRANT ${sql.raw(privileges)} ON TABLE ${tableList} TO ${identifier}`,
      );
    }
  });
}
