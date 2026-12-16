# Gradly | AI coding agent rules

**Version:** 1.0 · **Status:** implementation brief · **Product:** single-company internship management portal

## 1. Mandatory reading and execution contract

Before changing code, read these four files in order:

1. `agents_rules.md` — engineering, security and execution rules (this file).
2. `project_features.md` — canonical feature IDs F01–F24, workflows and acceptance requirements.
3. `ui_guidelines.md` — visual system, responsive patterns and screen behaviour.
4. `6_phase_timeline.md` — dependency order, deliverables and completion gates.

The `references/` folder contains the original Gradly brand kit, UI example kit, module specification, macro features, user flows, flowcharts, architecture PDF and SVG/CSS/JSON brand assets. Use the approved **Gradly** identity, not InternFlow or BrightPath. The Markdown files operationalize those specifications; new defaults are listed in `project_features.md`. Use the PDFs to clarify details and the visual examples as design targets. If a material conflict remains, record it and obtain a decision; never silently weaken security or omit scope. User-approved changes supersede these files; update the affected requirements and tests together.

Do not treat screenshots as working interfaces or sample numbers as real data. All production functionality must be backed by actual authorized operations and persistent data.

## 2. Agent workflow

- Inspect the repository, current branch, lockfile, configuration, schema, existing components and tests first. Preserve unrelated user work; do not reset, overwrite or delete existing files indiscriminately.
- For a fresh repository, initialize the stack below. For an existing repository, adapt rather than scaffold a second application. Maintain a single package manager and lockfile.
- Select the next incomplete phase. Create `docs/implementation-status.md` with phase, feature IDs, planned changes, status (`not started`, `in progress`, `blocked`, `verified`), verification evidence, open decisions and next steps. Do not mark a feature done because a page exists.
- Implement vertical slices: schema/migration → validation and authorization → service/transaction → UI → tests → documentation. Build real workflows rather than all frontend first and all database last.
- Before finishing each phase, run the applicable lint, typecheck, unit, integration, E2E and production build checks. Record actual commands and results. If a credential/service is absent, clearly mark the real integration blocked; mocks may support local tests only.
- Do not invent package APIs, versions, test results, deployment status, secrets or third-party capabilities. Consult installed package types and current official docs when necessary; pin compatible stable versions. Avoid unnecessary dependency upgrades.
- Continue independently on unblocked work. Ask before destructive production changes, sending real bulk messages, provisioning paid resources or changing policy/scope. Never execute a destructive migration against production as part of ordinary development.
- Keep changes small, cohesive and reversible. Use feature IDs in test names/PR summaries. At every handoff report implemented scope, files/migrations, test outcomes, known issues, dependencies and next phase. Do not claim production readiness without Phase 6 gates.

## 3. Architecture and required stack

One Next.js modular monolith; no separately deployed API server. Browser communicates with trusted Next.js server entry points; server communicates with Neon and external services. Never expose a privileged PostgreSQL URL to the client. Browser-only Neon Data API is not the selected architecture.

| Concern | Baseline |
|---|---|
| Application | Next.js App Router, React, strict TypeScript |
| UI | Tailwind CSS v4, shadcn/ui, Lucide, Satoshi/Inter, next-themes or equivalent |
| Forms | React Hook Form + Zod; server validates independently |
| Auth | Better Auth with Drizzle adapter; email/password, verification and reset |
| Database | Neon PostgreSQL, Drizzle ORM + Drizzle Kit, Neon serverless Pool/transaction-capable driver |
| Tables/charts | TanStack Table, Recharts |
| Learning content | Markdown with safe renderer and code highlighting; rich editor optional |
| Object storage | Private Neon Object Storage, AWS SDK v3 with path-style addressing, presigned upload/download |
| Email/jobs | Reloop transactional email API, DB outbox, protected scheduled Next.js route |
| Tests | Vitest, Playwright, isolated test database |
| Hosting | Vercel Node runtime proposed; VPS alternative, no static-only deployment |
| Optional | TanStack Query for genuinely interactive client-heavy data; React PDF for documents; monitoring provider |

Use Node runtime for DB/auth/storage operations where required by libraries. Choose compatible versions during Phase 1; do not assume newest versions work together. No Redis, separate Express/Hono/Nest backend, microservices, WebSockets or complex workflow engine in baseline. Adopt an external scanning service or isolated scanner for untrusted files; never simulate production scan success. No automatic code execution.

```mermaid
flowchart TD
  U[Browser: public / intern / mentor / admin / management] --> N[Next.js App Router]
  N --> E[Server Components / Actions / Route Handlers]
  E --> A[Session + permission + record scope + Zod]
  A --> S[Domain services and scoped queries]
  S --> D[(Neon PostgreSQL via Drizzle)]
  S --> R[Private Neon Object Storage signing and metadata]
  U -->|Short-lived signed PUT| Store[(Neon private objects)]
  R --> Store
  S --> O[Database outbox and scheduled jobs]
  O --> M[Email / scan provider]
```

## 4. Repository structure

```text
src/
  app/
    (public)/                 # landing, programs, inquiry, apply
    (auth)/                   # login, verification, reset, applicant status
    (workspace)/              # protected route groups
      intern/                 # /intern/*
      mentor/                 # /mentor/*
      admin/                  # /admin/*
      management/             # /management/*
    api/auth/[...all]/        # Better Auth handler
    api/jobs/                 # authenticated scheduler
    api/uploads/              # signing/finalization if route handlers are useful
    layout.tsx
    globals.css
  modules/
    auth/ inquiries/ applications/ interns/ enrollments/
    courses/ curriculum/ batches/ learning/
    assignments/ projects/ files/ assessments/
    attendance/ leave/ performance/ completion/
    notifications/ announcements/ documents/ reports/ settings/ audit/
  db/
    schema/                   # domain schema files; aggregate exports
    index.ts                  # server-only pooled connection
  lib/                        # auth, permissions, storage, email, dates, errors
  components/
    ui/                       # shadcn primitives
    shared/                   # reusable page shell, form/table patterns
    layouts/
  styles/                     # shared design tokens as needed
public/brand/                 # supplied SVG assets
drizzle/                     # committed SQL migration history (no runtime push)
tests/unit/ tests/integration/ tests/e2e/
docs/implementation-status.md
```

Each feature module owns `components/`, `schemas.ts`, `types.ts`, `queries.ts`, `service.ts`, `actions.ts` (as needed). Keep server-only files separate from UI imports. Avoid circular imports; cross-domain actions call explicit services rather than reaching into another module's UI. Do not add empty directories purely for appearance.

## 5. Engineering standards

- Prefer Server Components for protected initial reads; Client Components only for interactivity, forms, dialogs, drag/reorder, charts or local state. Do not fetch through your own HTTP endpoint from Server Components when a direct scoped service is available.
- Server Actions for ordinary authenticated mutations; Route Handlers for auth callbacks, uploads, webhooks, exports, cron or HTTP integrations. All are security boundaries. No trusted browser role, user ID, marks, timestamp or object key.
- Use strict TypeScript, meaningful names and typed DTOs. No `any`, blanket type assertions, ignored errors or TODO-only production paths. Zod validates dates, IDs, sizes, enums, ranges, array limits and normalized input; allowlist mutable fields.
- Prefer typed result contracts (`ok` + data or code/message/fieldErrors). Use safe public errors such as `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION`, `CONFLICT`, `WINDOW_CLOSED`, `UPLOAD_PENDING`; no stack traces or private records in responses.
- Every write validates ownership/scope and valid state transition in service layer, performs coupled changes in a transaction, records audit where required and invalidates affected data after commit. Use stable idempotency keys or unique constraints for retries. Outbox delivery is asynchronous from DB commit; do not roll back a committed business action because email failed.
- Use request-scoped/private data. Never share a cache of personal records across identities; public course catalog may be selectively cached. Revalidate by affected route/tag after mutations. Minimize fields and payloads; avoid N+1 and client-side full-table downloads.
- All lists have server-side search/filter/pagination and deterministic sorting (include ID tie-break). Proposed default page 25, max 100; export is separate and permission-checked. Use indexed joins and SQL aggregation. Load heavy editors/charts only when needed.

## 6. Database rules

Keep identity, application, intern profile and enrollment separate. One user may have many historical enrollments; enrollment carries batch and status. Batch pins an immutable published curriculum version. Use explicit migration files, foreign keys, unique constraints, indexes on FKs and common filters, typed enum/check constraints, created/updated timestamps, archive status where appropriate. Use `timestamptz` UTC; work date is a separate local calendar date. Use decimals or integer points for marks, not ambiguous floating point comparisons. JSONB only for genuinely configurable fields, versioned policies and rubric snapshots; core relations remain relational.

Required invariants:
- Unique normalized email; permanent intern ID unique. Never merge records on name or phone alone.
- One application decision history; idempotent approval transaction with locked batch capacity check and exactly one enrollment for that approval. Re-enrollment allowed through separate application/enrollment history; transfers retain history.
- Published curriculum and question versions immutable; copy to edit. Existing batches/attempts preserve their version and effective rules.
- Unique `(enrollment_id, work_date)` attendance; concurrent requests return existing check-in rather than create duplicates. Use transaction/constraints for conflicting leave or cutoff jobs.
- Submission attempts immutable after submission; new revision creates a new attempt. Unique allocation + attempt number; team submissions scoped by project membership, not arbitrary ID.
- Audit changes to admissions, roles, attendance, grades, certificates, exports and sensitive settings; append-only operational history (redact secrets). No hard-delete of historical enrollments/results by default.

Use local/test DB or Neon isolated branch for migration rehearsal and seed. Migration role separate from runtime least-privilege role; TLS required. No `drizzle-kit push` or automatic schema sync in production. Test upgrade path, backup/restore and rollback strategy before release.

## 7. Security, authorization and privacy

Authentication is not authorization. Apply session → account status → permission → record scope → workflow state on **every** protected read and write, including download signing, exports, search, background jobs and nested route handlers. Route layouts and hidden menus are not sufficient.

| Role | Default scope |
|---|---|
| Public | Published catalog, own inquiry/application entry; no directory |
| Applicant | Own draft, submitted application, decision and permitted documents only |
| Intern | Own profile and active enrollment; allocated content/tasks, own submissions and authorized project teams; own published history |
| Mentor | Explicitly assigned batches and their relevant learners/work; no other batches or global settings |
| Admin/HR | Permission-controlled operations across company; only authorized staff may assign roles |
| Management | Read-only authorized aggregates, permitted drill-down and exports; no attendance/grade/profile mutation |

Do not derive roles from user-submitted form fields. Separate internal feedback from published feedback. Use secure HttpOnly cookies, appropriate SameSite/Secure settings, CSRF/origin checks as supported, rate limiting for auth/public forms, verified email and password reset expiry. No phone-number password. Suspended user sessions cannot access protected data; revoke sessions when needed. Bootstrap first admin with a controlled one-time procedure; never seed default production password.

Collect only needed data and record consent version/time. Restrict resumes, college letters, contact details and internal notes. Logs must not contain passwords, access tokens, signed URLs, raw documents or unnecessary PII. Use output escaping/sanitization for Markdown, notes and CSV formula injection; reject executable HTML and unsafe URL schemes. Data retention and deletion/redaction require authorized policy, not casual hard deletes. Prevent IDOR, privilege escalation, mass assignment, XSS, SQL injection, brute force and file access leakage. Test negative cases explicitly.

## 8. Uploads and scheduled operations

Upload: authorize target → create upload intent with random server-generated key, allowed type/size/expiry → sign short-lived PUT → browser uploads directly to private Neon Object Storage → server HEAD verifies object/key/size/type and intent → quarantine/scan → clean result permits linking immutable attempt and review. Do not trust browser MIME or scan flags. Restrict bucket CORS to permitted origins. Scanner must inspect content safely, including archive limits/zip bombs, without executing code or extracting on the app host. Quarantine objects must not be accessible to reviewers or public. Handle cancellation/retry, expired intents, invalid files and orphan cleanup. Downloads require fresh scope check, clean status, short-lived signed GET and safe attachment disposition. Keep the documents and projects buckets private on the corresponding database branch. Store only object references and metadata in PostgreSQL.

Scheduler: protected route validates cron secret, claims durable DB job/outbox rows atomically, uses bounded retries/backoff and idempotency, logs failures. Attendance cutoff, reminder delivery, orphan cleanup and internship end flags must survive repeated runs. Use read-time lesson release when possible. Verify provider plan supports desired cadence; VPS cron is alternative. Do not require precise cron execution for data correctness; catch up missed windows safely.

## 9. Development environment and verification

Create `.env.example` (placeholders only), validate required configuration at startup/server boundary, separate dev/staging/prod. Suggested variables: `DATABASE_URL`, `DATABASE_MIGRATION_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `APP_URL`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `NEON_STORAGE_DOCUMENTS_BUCKET`, `NEON_STORAGE_PROJECTS_BUCKET`, `EMAIL_FROM`, `RELOOP_API_KEY`, `CRON_SECRET`, scanner provider credentials. Exact names must match implementation; no secret in `NEXT_PUBLIC_*`. Gitignore env/local dumps. Document required vs optional configuration.

Provide scripts for `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:integration`, `test:e2e`, `db:generate`, `db:migrate`, `db:seed` (test/demo only). Use actual supported commands for chosen package manager. Seed fictional examples for each role, two distinct batches, current and historical enrollment, submissions, attendance and approval states. Prevent seeds from accidentally running on production.

Definition of done per feature: authorized route and controls work with real persisted records; validation and negative states; desktop/mobile and both themes; loading/empty/error/success feedback; permission tests; relevant transaction/concurrency tests; audit and notifications where needed; documented migration and test evidence. No dead buttons, placeholder metrics, fake successful upload, fake check-in, fake email, or console-only workflows. Explicitly label sample data in local demo only.

## 10. Release gates

Use GitHub CI; lint/types/tests/build on PR, isolated staging DB/bucket, reviewed migrations, environment secrets, HTTPS, security headers, verified role E2E and accessibility, upload scan and email integration, job schedules, backup and restoration drill, performance/load test with agreed volumes, monitoring/error reporting, rollback runbook and stakeholder UAT. A green build alone does not mean ready. Phase 6 is responsible for all gates; if any critical integration or security test is blocked, release is blocked.
