# Gradmy

Gradmy is a single-company internship management portal for onboarding, permissions and progress tracking. Check the assigned issue and the current implementation with your mentor before changing behavior.

**First contribution** · [Onboarding](docs/intern-onboarding.md) · [Setup](docs/getting-started.md) · [Architecture](docs/architecture.md) · [Testing](docs/testing.md)

**Working agreements** · [Contributing](CONTRIBUTING.md) · [Code](CODING-STANDARD.md) · [Git](GIT-STANDARD.md) · [Agents](AGENTS.md) · [Conduct](CODE_OF_CONDUCT.md) · [Security](SECURITY.md) · [Rights](docs/rights.md)

## Local development

Next.js App Router pages in src/app use server actions and route handlers. Keep authenticated changes server-side, check session, account status, permission, record scope and workflow state, then use Drizzle transactions against PostgreSQL. Keep audit records append-only. Treat uploads, exports, scheduled jobs and invitation links as independent authorization boundaries.

Install Node.js 24 and npm. Start with [environment setup](docs/getting-started.md) before running the app. From the repository root:

```sh
npm ci
npm run dev
```

Use `npm run check:push` for fast checks and `npm run verify` for the [full suite](docs/testing.md). Reviewers should read the [maintainer guide](docs/maintainer-guide.md).

Gradly is a single-company internship management portal. Phase 1 provides the application shell, account lifecycle, role-based access, and the foundation for settings, audit, and notifications. See [implementation status](docs/implementation-status.md) for verification and open items.

Use the local `APP_URL` from `.env.local`. Start from `.env.example` when setting up a new environment. Public pages and the UI shell can start before integrations are configured.

## Connect Neon PostgreSQL and Reloop

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Neon pooled connection for the limited Gradmy runtime role |
| `DATABASE_MIGRATION_URL` | Direct Neon connection to the same database with the migration owner role |
| `APP_URL`, `BETTER_AUTH_URL` | The same application origin. Use HTTPS outside loopback development |
| `BETTER_AUTH_SECRET` | A locally generated random secret of at least 32 characters |
| `EMAIL_FROM`, `RELOOP_API_KEY` | The verified Reloop sender and the server-side API key |
| `CRON_SECRET` | A separate random secret for the scheduled email worker |
| `TEST_DATABASE_URL` | A fresh PostgreSQL database named `gradly_test` or `gradly_test_<suffix>`, reserved for tests |

Run `npm run db:migrate` with the migration role to apply the committed schema and grant Phase 1 table privileges to the existing runtime role named in `DATABASE_URL`. Keep the migration connection in the migration environment and use only the restricted account on the deployed app. The runtime can insert and read audit events.

Create the first admin through a one-time invitation. The invited person signs up with the matching address, verifies it, and accepts the invitation before opening the admin workspace.

```sh
npm run db:bootstrap-admin -- admin@example.com --send
```

Use `--send` only when the connected Reloop sender should deliver real email. Without it, the command queues the invitation. Schedule the worker with `Authorization: Bearer <CRON_SECRET>` against `/api/jobs/email` for durable retries. A valid request returns counts and omits recipient data.

Gradmy runs Better Auth inside its own Next.js server. Neon provides the database and object storage. Use the same environment-specific Better Auth secret while mail is queued, because pending outbox payloads are encrypted with a key derived from it.

## Connect Neon Object Storage

Use the `documents` and `projects` private buckets on the database’s Neon branch. Documents includes application material and issued documents. Projects holds assignment and project submissions. The runtime uses Neon's S3-compatible endpoint with path-style addressing.

A Neon CLI import scoped to Object Storage preserves the database, Reloop, and Gradmy settings:

```sh
npx neon@9.13.0 env pull --project-id <project-id> --branch <branch> --service object-storage --file .env.local
npm run storage:check
```

Alternatively, use **Connect → Storage → Parameters only** in the Neon console and paste the four `AWS_*` values into the ignored `.env.local`. The check uses only read-only bucket requests. Phase 2 will add scoped upload intents and downloads, approved browser origins, quarantine, and file scanning.

## Verify changes

```sh
npm run lint
npm run typecheck
npm test
npm run test:integration
npm run build
npx playwright install chromium --only-shell
npm run test:e2e
```

The PostgreSQL integration checks cover authentication, staff access, and queued email with an isolated transport substitute. They never contact Reloop. Use a fresh test database for each run. The Playwright suite starts the production build with email delivery disabled. Its staff flow uses the same isolated test database when provided.

For fictional local accounts, apply the migration to an isolated database named `gradly_test`, set `TEST_DATABASE_URL` and `GRADMY_SEED_PASSWORD`, then run `npm run db:seed`.

## Phase 2 admissions

In the admin workspace, invite and activate a mentor, create a course, and publish a curriculum version. Create a batch with that mentor and version, open the batch, and publish the course. Applicants can then browse Programs, send an inquiry, or start an application. Applicants can optionally attach a scanned PDF resume before submission. Approve a submitted application into an eligible batch to grant intern access.

Set CLAMAV_HOST and CLAMAV_PORT for a ClamAV daemon on the same machine or a trusted private network. For the Windows development machine, the verified portable ClamAV package is under the user's Local AppData Gradmy/ClamAV folder. The existing clamd.conf binds to 127.0.0.1:3310. To restart it or refresh signatures, run clamd.exe with that clamd.conf and freshclam.exe with the adjacent freshclam.conf, respectively. Run the scanner separately from the Next.js process.

The documents bucket must permit signed PUT uploads from the exact APP_URL origin. The local origin has been configured on the development bucket. The server scans the quarantine copy and stores a separate clean copy before enabling submission or download. The server never treats an unavailable scanner as a clean verdict.

Set GRADMY_VERIFY_STORAGE=1 and TEST_DATABASE_URL to a disposable test database to run the optional live Playwright upload test. It uses the configured development storage and ClamAV service and cleans up its own test objects.

## Phase 3 daily operations

Set batch workdays, holidays, deadlines, and the optional verification and checkout rules under Attendance. Call /api/jobs/attendance every few minutes with the configured Bearer CRON_SECRET. The job evaluates each batch in its local timezone and safely catches up after interruptions.

Publish edited curriculum as a new version and pin it when configuring a batch. Lessons unlock on the enrollment schedule. Use the private documents bucket for lesson resources and the private projects bucket for assignment submissions. Both allow signed PUT from the exact application origin. The upload limit is 10 MB for scanned PDF and ZIP files.

## Phase 4 projects and assessments

Create reusable templates in the admin Project library. In Projects, select a batch and template version, set dates, and select one intern or a project team. Mentors review milestone activity, resolve blockers, and publish final feedback or request revisions. A project file can be a PDF, ZIP, PNG, JPEG, or Markdown attachment up to 10 MB. The server scans files before submission and serves verified downloads as attachments.

Build the batch question bank before publishing an assessment. An assessment keeps the selected question versions. Interns can save and resume within the server deadline. Multiple-choice marks are calculated on submission or expiry. Mentors grade manual answers and publish results separately. Coding and practical questions accept text, links, or a scanned PDF or ZIP and are reviewed by staff.

Schedule /api/jobs/assessments with the same Bearer CRON_SECRET as the other protected jobs. It closes expired attempts even when no browser is open. The server also enforces the deadline whenever an intern saves or submits.

## Phase 5 lifecycle workflows

Publish a course rubric and eligibility rules under Admin → Performance. Mentors can record weekly feedback, publish scorecards and recommend completion. Admins verify evidence, record a completion decision, and issue a certificate on the completed enrollment. Certificates and college records use the private documents bucket. Alumni retain historical enrollment records and can apply again through Programs.

Use Announcements for company, course, and batch updates. Save a draft first to attach a scanned PDF. Schedule /api/jobs/communications with the existing job secret to release planned notices and send opted-in deadline reminders.

Management can open Analytics and Reports with role-scoped enrollment, project and performance data. The report preview and download use the same filters. See [the release runbook](docs/release-runbook.md) for staging and recovery.
