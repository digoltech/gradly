# Gradly implementation status

## Phase 1 — Foundation, authentication and design system

**Status:** Implemented and checked. The first development admin has accepted the invitation.

| Feature | Delivered |
| --- | --- |
| F01 | Gradly-managed Better Auth sessions, sign-up, email verification, password reset, applicant status, staff invitations, and account suspension with session revocation. Authenticator-based MFA is deferred. Staff workspaces require a verified account and the assigned role. |
| F02 foundation | Scoped staff and account management, organization name and timezone settings, protected admin mutations, and audit history. |
| F19 foundation | Recipient-scoped notifications, encrypted transactional email queue, retry worker, and Reloop delivery. |
| F24 foundation | Versioned Drizzle migrations, restricted Neon runtime role, database-backed auth rate limiting, access guards, and CI checks. Neon Object Storage is configured for the `documents` and `projects` buckets. |

## Verification evidence

Verified on Node.js 24.

| Check | Result |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Passed. |
| `npm test` | 4 unit tests passed. |
| `npm run test:integration` | 3 tests passed on isolated PostgreSQL. Verified migrations and reruns, role and invitation checks, password sign-in for previously enrolled accounts, password reset, suspension, and concurrent email claiming. |
| `npm run build` | Passed. |
| `npm run test:e2e` | 3 Chromium tests passed, including a mobile mentor signing in directly and being denied an admin route. |
| Sign-in screen spot checks | Reviewed the desktop dark and mobile light layouts with agent-browser. Playwright also exercised mobile theme switching. |
| `npm run db:migrate` | Applied both migrations on the Neon development database. Verified that the runtime can append audit events and cannot update them. |
| `npm run storage:check` | Signed, read-only bucket checks succeeded for `documents` and `projects`. |
| Live Reloop delivery | Reloop accepted one verification message for the designated test inbox and one first-admin invitation. Both jobs are recorded as sent. Inbox receipt and live admin onboarding require the recipient. |

## Before Phase 2 admissions

- Keep `APP_URL` and `BETTER_AUTH_URL` aligned while opening development links.
- Use the Phase 2 storage and scanner setup below for admissions.
- Resolve the older mentor query and management hiring recommendation flows before building either behavior.

## Phase 2 — Admissions and onboarding

**Status:** Core local and development workflows implemented and verified.

- **F03:** Admin course catalog, curriculum publishing, batch configuration, capacity, and assigned mentor. Applicants see open programs.
- **F04:** Public and staff-entered inquiries, assignment, follow-up, contact history, duplicate flags, and conversion to a verified applicant’s draft.
- **F05:** Five-step application, saved progress, form versions, consent, and private PDF resume upload with ClamAV scanning.
- **F06:** Submission snapshots, correction requests, approval and rejection, bulk decisions, applicant notifications, and atomic seat allocation.
- **F07–F08:** Permanent intern profiles, filtered and audited CSV export, assigned mentor and limited management views, onboarding, and enrollment change history.

The admissions migration ran on the Neon development branch. The existing documents bucket accepts uploads from the local Gradly origin. ClamAV 1.5.5 is configured on loopback, and a test PDF received a clean result. The Playwright journey used a real signed upload to Neon and the running scanner, then submitted the application, approved it, and acknowledged onboarding.

Lint, type checks, production build, 4 unit tests, 4 PostgreSQL integration tests, and 4 Chromium tests passed. PostgreSQL tests also covered corrections and competing approvals for the last seat. No sample catalog was published on the development branch.

The current intake uses one PDF resume and one primary mentor per batch. Hosted scanner deployment and scheduled quarantine cleanup still need release configuration.

## Phase 3 — Daily attendance, curriculum and assignments

**Status:** Core workflows implemented and verified on development infrastructure.

- **F09–F10:** Versioned Markdown curriculum with ordered lessons, required progress, batch release offsets, and private scanned resources. Admins publish, assigned mentors edit drafts, and interns open only the released lessons in their pinned version.
- **F11–F12:** Batch or selected-intern allocations, text/link/PDF/ZIP submissions, private quarantine and scanning, immutable attempts, deadline enforcement, draft grading, published feedback, and revisions.
- **F16:** Batch-local workdays, check-in and optional check-out, cutoff finalization, verification, leave and corrections, and audited staff changes.

Migrations 0003 and 0004 applied on Neon development. The projects bucket now allows signed PUT from the local app origin. Lint, type checks, build, 4 unit tests, 7 PostgreSQL integration tests, and 4 Chromium scenarios passed. Chromium exercised real Neon and ClamAV for resume, curriculum-resource, and assignment uploads. It verified dashboard check-in and persistence after reload, a locked resource, persistent lesson completion, expired and malformed upload handling, signed download, and feedback visibility on mobile. Integration exercised attendance boundaries, duplicate check-ins, checkout, approved leave, audited corrections, holidays, cutoff replay, independent curriculum versions, scoped assignments and retained revision attempts. Schedule the protected attendance endpoint when setting up hosted jobs.

## Phase 4 — Projects and assessments

**Status:** Core workflows implemented and verified on development infrastructure.

- **F13–F14:** Versioned project templates, individual or team allocations, member responsibilities, milestones, blocker reporting and resolution, and mentor progress filters. The intern dashboard shows live milestone progress across active projects.
- **F15:** Private Neon uploads and ClamAV scans, immutable project submissions, mentor demo/viva and rubric review, distinct team and individual feedback, and revision and approval workflows.
- **F17:** Versioned batch question banks, fixed assessment blueprints, timed attempts with autosave, server-enforced expiry, multiple-choice scoring, manual grading, and separate result publication.
- **F19:** In-app project, blocker, submission, assessment and result events. Assignment and project notifications include deadlines. Recurring deadline reminders and broader notification preferences remain part of the notification rollout.

Migration 0005 applied on the Neon development database. Verified that the runtime can update assessment attempts and has read/insert access to project attempts and question versions. Lint, type checks, production build, 4 unit tests, 9 PostgreSQL integration tests and 5 Chromium scenarios passed. The Chromium scenario used a real signed ZIP upload and assessment PDF upload, checked that nonmembers and staff outside an active assessment could not view restricted files, and confirmed that team feedback, individual feedback and assessment grades appear only to the intended recipients. It also verified autosave and reopening an attempt on a small viewport, with desktop dark and mobile light captures.

The existing local environment supports both phases. Set up hosted schedules for attendance finalization and assessment expiry, along with hosted scanner and quarantine cleanup configuration, during release preparation.

## Workspace redesign and table downloads

The staff and intern dashboards share a collapsible sidebar, workspace-page search, profile controls, and mobile navigation. Operational tables share sorting, filters, selection, pagination, and the download dialog. Admissions, the management directory, accounts, invitations, audit events, and notifications apply their authorized server queries across all result pages. Other tables export their displayed batch, enrollment, or history scope. Downloads support PDF, CSV, Excel (.xlsx), and HTML, with a limit of 5,000 records per file.

Verification used an isolated local database. Lint, typecheck, the production build, four unit tests, nine integration tests, and three existing browser scenarios passed. Two storage-backed browser scenarios were skipped. Chromium checks covered the sidebar preference, profile menu, page search, column sorting, filters, selection across pages, editing selection in the dialog, keyboard focus, and layouts at 360, 390, 768, 1024, and 1440 pixels. File inspection verified that the CSV contained all 27 matching records and that the Excel, HTML, and PDF files contained the three selected records.

## Responsive and visual refinement

Reviewed all 110 page templates through 144 route scenarios at 360, 390, 768, 1024, and 1440 pixels using an isolated local database. Corrected the fixture context for the mentor performance and alumni detail views and rechecked them successfully. The final regression pass covered 15 scenarios, including expanded forms and long application values, with no viewport overflow.

The layout fixes include tablet invitation and curriculum forms, intrinsic grid sizing, wrapping action groups, constrained upload controls, readable table widths with contained scrolling, and long-value wrapping in application summaries. Mobile text inputs use a readable 16px size. Drawer, profile, sidebar, and download controls were exercised in Chromium, with desktop light and phone dark visual inspection.

Phosphor replaces Lucide throughout the interface. Navigation uses consistent regular icons with a duotone selected state. Repeated metric icons, decorative arrows, oversized welcome treatments, and excess surface gradients were removed. Gradly’s brand colors remain, with restrained blue gradients on compact introductions and key actions. The visual direction is a focused internship workspace with readable records and compact navigation.

Lint, type checking, the production build, and four unit tests passed. Nine database integration tests also passed during the responsive audit. The browser layout review covers the implemented screen templates and the tested form and dialog states.

The visual review followed [Unslop by Damir Sokolovsky](https://heydamir.design/unslop), licensed CC BY 4.0.

## Consistent table search and filters

All tables use shared controls with search above a single filter row. Batch, date and report selectors now sit inside the relevant table panel. Labels, field sizes and apply/clear actions follow the same pattern. Narrow screens keep filters on one horizontally scrollable row without expanding the page. Operational reports now search their authorized results on the server, with matching counts and exports.

Lint, type checking, the production build and all 11 integration tests passed. The report-search regression test also passed after adding assertions for counts and selected exports. Chromium verified 16 administrative table views at 360, 390, 768, 1024 and 1440 pixels, six intern views at phone, tablet and desktop widths, and searches across all nine management report types. Search, project-template facets and filtered report exports passed, with no detected page overflow or wrapping filter controls. Desktop and phone screenshots were visually inspected.

## Phase 5 — Performance, completion, certificates and management

**Status:** Implemented and verified in development.

- **F18, F21:** Versioned course rubrics, published and provisional scorecards, weekly feedback, completion eligibility, mentor recommendations, audited admin decisions, alumni and hiring outcomes, and same-profile re-enrollment.
- **F20:** Template-based private PDFs, certificate preview, eligibility, download, revocation and replacement, plus scanned college documents.
- **F19:** Company, course, or batch announcements, scanned attachments, recipient-scoped links, preferences, deadline reminders and idempotent scheduled delivery.
- **F22–F23:** Read-only management analytics, cohort comparisons, operational reports, audited exports, and consistent scope and filtering across previews and downloads.

Migrations 0006 and 0007 are applied to the Neon development database. The database integration suite covered immutable evidence, eligibility failures, completed enrollments, extension, same-profile re-enrollment, notification replay and filtered report reconciliation. The browser gate used real Neon Storage and ClamAV for attachments and generated certificates. It covered certificate download, cross-intern and management denial, revocation and replacement, and reconciled a filtered CSV download. The sample certificate was rendered and visually checked.

## Phase 6 — Release verification

**Status:** Local release verification passed. Hosted staging and production promotion remain pending.

Lint, type checks, the optimized build, 4 unit tests, 11 PostgreSQL integration tests and 6 Chromium scenarios passed. The suite exercised live development storage and ClamAV, private file access, attendance and assessment rules, certificate issuance and revocation, report filters, CSV and Excel export, job authentication, and responsive checks. The dependency audit reported zero vulnerabilities. The readiness endpoint returned HTTP 200 with the Neon development connection.

The isolated PostgreSQL 18.7 restore matched 68 tables and 147 synthetic rows. A 500-enrollment local benchmark recorded 13.2 ms p95 for a 25-row report preview and 20.8 ms p95 for management metrics. Quarantine cleanup ran in preview mode and deleted zero objects.

The remaining gates are a confirmed hosting project and isolated staging configuration, hosted provider smoke tests and recovery, workload confirmation, stakeholder UAT and production authorization. See [release verification](release-verification.md) and [the runbook](release-runbook.md).
