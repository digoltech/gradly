# Gradly | System architecture

Gradly manages a single company's internship programme. An applicant can become an intern, complete several enrolments and retain one permanent profile. Staff access is granted independently of that lifecycle.

## Request and data boundaries



```mermaid
flowchart TD
Visitor[Applicant or intern] --> UI[Next.js App Router]
Staff[Admin, mentor or management] --> UI
UI --> Identity[Better Auth session and role grants]
Identity --> Services[Server actions and route handlers]
Services --> DB[(PostgreSQL via Drizzle)]
Services --> Files[Private object storage]
Files --> Scan[ClamAV scan]
Jobs[Scheduled POST requests] --> Services
DB --> Queue[Encrypted email outbox]
Queue --> Delivery[Reloop]
```


| Layer | Implementation | Responsibility |
|---|---|---|
| Presentation | React and TypeScript in src/app | Public catalogue, account forms, staff workspaces and intern pages. Dynamic admin sections share route handlers for lists and details. |
| Identity | src/modules/auth | Better Auth handles credentials and sessions. The server loads active users, checks verification and reads current grants. |
| Domain | src/modules | Server actions connect forms to services. Services check scope, validate transitions and persist changes. A form submission need not have a separate REST endpoint. |
| Persistence | src/db/schema and drizzle | Versioned PostgreSQL tables and transactions. Admissions serializes competing changes so a seat cannot be allocated twice. |
| Files | src/modules/files | Keep documents and project work private. Signed transfers, scanning and scoped reads separate upload from acceptance. |
| Delivery | notifications and closure | Recipient records support inboxes. An encrypted outbox separates commits from external email delivery. |

## Record ownership and history


```mermaid
flowchart LR
U[User] --> A[Application]
A --> R[Revisions and decisions]
U --> P[Intern profile]
P --> E[Enrolments]
C[Course] --> B[Batch]
B --> E
C --> V[Curriculum versions]
V --> L[Lessons]
E --> W[Attendance and learning evidence]
E --> S[Attempts and reviews]
E --> F[Scorecards and closure]
F --> I[Issued documents]
```


These are logical associations. The profile identifies a person across batches. An enrolment identifies the period against which attendance, work and completion are evaluated. A new enrolment must preserve earlier reviews and issued records.

**admissions.ts** — courses, curriculum_versions, batches, registration_forms, colleges, applications, admission_documents, application_revisions, application_decisions, inquiries, inquiry_events, intern_profiles, enrollments, enrollment_events

**auth.ts** — users, sessions, accounts, verifications, two_factors, auth_rate_limits

**closure.ts** — course_rubrics, weekly_feedback, scorecards, completion_recommendations, completion_decisions, intern_reflections, hiring_history, document_templates, issued_documents, announcements, announcement_recipients, announcement_attachments, notification_preferences, notification_events, college_documents

**daily.ts** — lesson_resources, lessons, lesson_completions, attendance_policies, attendance, attendance_requests, attendance_changes, assignments, assignment_allocations, assignment_uploads, assignment_attempts, assignment_reviews

**evaluation.ts** — project_templates, projects, project_members, project_milestones, project_activity, project_attempts, project_evaluations, assessment_questions, assessments, assessment_blueprint, assessment_allocations, assessment_attempts, assessment_results, work_files

**foundation.ts** — role_grants, staff_invitations, organization_settings, audit_events, email_outbox, notifications


## HTTP boundaries

The following handlers live under src/app. Workspace reads and mutations also use server components and actions inside the module directories.

| Path | Purpose |
|---|---|
| /api/auth/[...all] | Account and session operations |
| /api/admissions/resume, /api/daily/lesson-resource, /api/daily/submission, /api/work/files | Access to application, learning and submission files |
| /api/documents/[id], /api/documents/college, /api/announcements/attachments | Recipient or staff downloads |
| /api/admissions/export, /api/operations/export, /api/workspace/export | Filtered exports within caller scope |
| /api/jobs/email, /api/jobs/communications, /api/jobs/attendance, /api/jobs/assessments | Authenticated scheduler calls for delivery, reminders, attendance and exam expiry |
| /api/health | Uncached database readiness query. A failed query returns HTTP 503. |

## Deployment and recovery

Build Next.js for the Node runtime. Apply migrations with the migration identity and run the application with restricted database privileges. Configure the public origin, auth secrets, database, private Neon storage, scanner and email delivery outside source control. Use the existing release runbook for environment-specific commands.

Probe readiness before accepting traffic. Verify scheduler authorization separately from database health. Monitor queued mail, expired attempts and quarantined uploads. Reconcile retries against existing events before replaying them. A healthy database alone cannot demonstrate working mail or scanning.
