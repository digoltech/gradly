# Gradly | Modules and features

## Verification record

18 December 2026 · Vitest passed 4 unit and 11 integration tests on disposable PostgreSQL. Chromium used the existing Next.js production build. Three browser cases passed and three were skipped. The three storage-dependent journeys require a disposable storage service and ClamAV. They remain blocked. Earlier evidence from docs/release-verification.md is identified separately below.

“Passed” covers the named scenario only. A passing service test does not establish that every control works in a browser. Source paths below are relative to src/modules unless otherwise indicated.

| Feature | Browser check | Backend check |
|---|---|---|
| F01 Authentication | Passed · redirects | Passed · accounts |
| F02 Roles and settings | Passed · mentor denied admin | Passed · accounts |
| F03 Courses and batches | Code-reviewed | Passed · admissions |
| F04 Inquiries | Code-reviewed | Passed · admissions |
| F05 Registration | Blocked journey | Passed · admissions |
| F06 Approval | Blocked journey | Passed · admissions |
| F07 Intern directory | Blocked journey | Passed · admissions |
| F08 Enrollment | Blocked journey | Passed · admissions |
| F09 Curriculum authoring | Blocked journey | Passed · daily |
| F10 Learning | Blocked journey | Passed · daily |
| F11 Assignment allocation | Blocked journey | Passed · daily |
| F12 Assignment review | Blocked journey | Passed · daily |
| F13 Project library | Blocked journey | Passed · evaluation |
| F14 Project workspace | Blocked journey | Passed · evaluation |
| F15 Project review | Blocked journey | Passed · evaluation |
| F16 Attendance | Blocked journey | Passed · daily |
| F17 Assessments | Blocked journey | Passed · evaluation |
| F18 Performance | Blocked journey | Passed · evaluation |
| F19 Communications | Blocked journey | Passed · evaluation |
| F20 Documents | Blocked journey | Passed · evaluation |
| F21 Completion | Blocked journey | Passed · evaluation |
| F22 Management | Blocked journey | Passed · evaluation |
| F23 Reporting | Blocked journey | Passed · evaluation |
| F24 Security and maintenance | Passed · mobile theme | Passed · job denial |

## F01 Authentication

Account holder verifies identity. Reject suspended users and unsafe redirects.

- **Entry** /login, /register, /account/security
- **Implementation** auth/config, auth/server
- **Prior development evidence** Account integration and Chromium sign-in, protected redirects, verification/reset, suspension and session revocation
- **Remaining check** Staging HTTPS and inbox receipt.

## F02 Roles and settings

Admin invites staff and changes grants. Check active admin permission on mutation.

- **Entry** /admin/staff, /admin/settings, /admin/audit
- **Implementation** staff/service, settings/service
- **Prior development evidence** Staff invitation/rules and admin/mentor/management boundaries
- **Remaining check** Confirm workspace roles and organization settings.

## F03 Courses and batches

Admin publishes dates and capacity. Hide unavailable courses.

- **Entry** /programs, /admin/courses, /admin/batches
- **Implementation** admissions/catalog, admissions/service
- **Prior development evidence** Course and batch setup, published curriculum and seat validation
- **Remaining check** Confirm operational cohort schedule.

## F04 Inquiries

Visitor submits contact details. Staff update the pipeline and preserve events.

- **Entry** /inquiry, /admin/inquiries
- **Implementation** admissions/service
- **Prior development evidence** Intake, conversion and scoped pipeline
- **Remaining check** Validate production fields and volume.

## F05 Registration

Applicant edits an owned draft. Require complete steps and acceptable documents.

- **Entry** /application, /application/status
- **Implementation** admissions/form, admissions/service
- **Prior development evidence** Application draft, clean PDF and submission through Chromium
- **Remaining check** Verify staged storage origin and scanner.

## F06 Approval

Admin records a decision against the submitted revision. Recheck duplication and capacity.

- **Entry** /admin/applications
- **Implementation** admissions/service
- **Prior development evidence** Correction, approval, seat race and duplicate handling
- **Remaining check** Stakeholder approval walkthrough.

## F07 Intern directory

Admin manages profiles. Keep private details outside unrelated workspaces.

- **Entry** /admin/interns, /intern/profile
- **Implementation** admissions/service, admissions/reports
- **Prior development evidence** Permanent profile and scoped directory/export
- **Remaining check** Review role visibility and export policy.

## F08 Enrollment

Admin changes participation. Preserve prior events on transfer.

- **Entry** /admin/batches/[id]/enrollments, /intern/enrollments
- **Implementation** admissions/service
- **Prior development evidence** Enrollment, transfer, onboarding and history
- **Remaining check** Confirm cohort operations.

## F09 Curriculum authoring

Staff prepare drafts. Preserve published versions when editing.

- **Entry** /admin/courses/[id]/curriculum, /mentor/batches/[id]/curriculum
- **Implementation** daily/learning
- **Prior development evidence** Immutable published version, release offsets and scanned resources
- **Remaining check** Review sample curriculum versions.

## F10 Learning

Intern opens released content. Prevent access before release and repeated completion.

- **Entry** /intern/learning/[id]
- **Implementation** daily/learning
- **Prior development evidence** Locked-resource denial and completion persistence after reload
- **Remaining check** Validate user navigation on hosted mobile.

## F11 Assignment allocation

Staff publish to eligible recipients. Enforce the target scope.

- **Entry** /mentor/assignments, /admin/assignments
- **Implementation** daily/assignments
- **Prior development evidence** Published allocation limited to the intended intern or batch
- **Remaining check** Confirm reviewer permissions.

## F12 Assignment review

Intern submits clean work. Reviewer controls publication and revision requests.

- **Entry** /intern/assignments/[id], /mentor/reviews
- **Implementation** daily/assignments, files/scan
- **Prior development evidence** Scanned files, expiry, immutable attempts and publish visibility
- **Remaining check** Confirm file limits in staging.

## F13 Project library

Admin manages templates. Pin the selected version for new projects.

- **Entry** /admin/project-library
- **Implementation** projects/service
- **Prior development evidence** Independent projects reuse pinned template versions
- **Remaining check** Review reusable templates.

## F14 Project workspace

Members update milestones and blockers. Deny outsiders.

- **Entry** /intern/projects/[id], /mentor/projects
- **Implementation** projects/service
- **Prior development evidence** Membership isolation, milestone state and blocker resolution
- **Remaining check** Test with intended team sizes.

## F15 Project review

Team submits a revision. Assigned reviewer preserves earlier reviews.

- **Entry** /intern/projects/[id]/submissions, /mentor/projects/[id]/review
- **Implementation** projects/service, files/private-work
- **Prior development evidence** Signed ZIP, scoped reviewer, revision history and individual feedback
- **Remaining check** Confirm hosted ZIP scanning.

## F16 Attendance

Intern requests leave or correction. Staff review using the batch calendar.

- **Entry** /intern/attendance, /mentor/attendance
- **Implementation** daily/attendance
- **Prior development evidence** Local time cutoffs, duplicate check-in, leave, corrections and replay
- **Remaining check** Enable and observe cutoff scheduler.

## F17 Assessments

Intern attempts a fixed paper. Reject late edits. Reviewer publishes results.

- **Entry** /intern/assessments, /mentor/assessments
- **Implementation** assessments/service
- **Prior development evidence** Autosave, fixed deadline, scoring, scoped PDF and published grades
- **Remaining check** Enable and observe expiry scheduler.

## F18 Performance

Mentor provides feedback. Intern sees published results only.

- **Entry** /intern/performance, /mentor/performance
- **Implementation** closure/performance
- **Prior development evidence** Weighted evidence, private feedback, publication and immutable snapshots
- **Remaining check** Approve course-specific weights.

## F19 Communications

Staff target recipients. Apply preferences and deduplicate delivery.

- **Entry** /notifications, /intern/notifications, /admin/announcements
- **Implementation** closure/communications, notifications/outbox
- **Prior development evidence** Scoped announcements, scanned attachments, lesson release and deadline reminders, preferences and replay
- **Remaining check** Schedule delivery and verify staged Reloop inbox receipt.

## F20 Documents

Admin issues or revokes a document. Check recipient before download.

- **Entry** /admin/documents, /intern/documents
- **Implementation** closure/documents
- **Prior development evidence** Real generated PDF, download scope, revocation and replacement
- **Remaining check** Validate approved letter language and privacy choices.

## F21 Completion

Mentor recommends and admin decides. Preserve the decision and hiring history.

- **Entry** /mentor/completion, /admin/completion, /intern/completion
- **Implementation** closure/service
- **Prior development evidence** Eligibility, extension, approved completion, hiring outcomes and same-profile re-enrollment
- **Remaining check** Stakeholder UAT.

## F22 Management

Management reads aggregates without acquiring operational write permissions.

- **Entry** /management, /management/batches
- **Implementation** closure/reports, admissions/reports
- **Prior development evidence** Cohort totals, scoped metrics and read-only role
- **Remaining check** Review dashboard definitions and filters with stakeholders.

## F23 Reporting

Staff filter within scope. Reconcile exported rows with preview and escape spreadsheet formulas.

- **Entry** /admin/reports, /mentor/reports, /management/reports
- **Implementation** closure/reports, workspace-reports
- **Prior development evidence** Preview/export reconciliation, formula escaping and export auditing
- **Remaining check** Validate expected export sizes and formats.

## F24 Security and maintenance

Operator checks readiness. Reject unauthenticated job calls and isolate unsafe files.

- **Entry** /api/health, /api/jobs/*, /admin/audit
- **Implementation** auth/server, files/scan, src/app/api/jobs
- **Prior development evidence** Local role denial and upload checks, dependency audit, job authorization, readiness probe, quarantine inspection and isolated restore
- **Remaining check** Hosted hardening, monitoring and load validation.
