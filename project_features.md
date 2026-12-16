# Gradly | Complete functional specification

**Version:** 1.0 · **Scope:** end-to-end single-company internship portal · **Audience:** AI coding agents, developers and QA

This document translates the 24 macro features, 18 modules and role-wise flows in `references/` into implementable requirements. F01–F24 are stable IDs used by the six-phase timeline and test cases. All listed features are in the full six-phase scope unless explicitly deferred. Read `agents_rules.md` for shared technical/security requirements and `ui_guidelines.md` for appearance and screen states.

## 1. Product objective and operating model

Gradly manages prospective interns, registration/approval, ongoing and historical enrollments, curricula, attendance, assignments, projects, assessments, mentor feedback, certificates and management reporting. A permanent intern identity is distinct from any particular enrollment. The company can repeat courses with different schedules, versions and batches without losing old records. Learning and work proceed in parallel with daily attendance, not one after another.

```mermaid
flowchart TD
  A[Public inquiry / application] --> B[Verify email and submit application]
  B --> C{Admin decision}
  C -->|Correction| B
  C -->|Reject| D[Recorded decision]
  C -->|Approve| E[Allocate batch and activate enrollment]
  E --> F[Onboard intern]
  F --> G[Daily attendance and learning]
  F --> H[Assignments and assessments]
  F --> I[Project milestones and submissions]
  G --> J[Performance and completion review]
  H --> J
  I --> J
  J --> K{Eligible and approved?}
  K -->|Not yet| L[Resolve outstanding work or extend]
  L --> J
  K -->|Yes| M[Complete and issue documents]
  M --> N[Alumni history / possible re-enrollment]
```

## 2. Roles and action scope

| Capability | Applicant | Intern | Mentor | Admin/HR | Management |
|---|---|---|---|---|---|
| Inquiry / application | Own | Reapply | No | Manage | Aggregate |
| Profile / documents | Own permitted | Own permitted | Assigned scoped | Permission-scoped | Limited read |
| Courses / batches | Published | Enrolled | Assigned | Manage | Read |
| Curriculum | None | Released own | Assigned author/publish if granted | Manage | Read |
| Attendance / leave | None | Self check-in/request | Assigned verify/approve | Manage | Read |
| Assignments / projects | None | Allocated work | Assigned create/review | Manage | Read |
| Assessments / feedback | None | Own attempt/results | Assigned create/grade | Manage | Read |
| Completion / certificates | None | Own issued records | Recommend | Approve/issue/revoke | Read |
| Staff / settings / audit | None | Own preferences | Own preferences | Explicit permission | No mutation |
| Reports / exports | None | Own records | Assigned scope | Authorized company scope | Authorized read/export |

Public unauthenticated visitors can browse published programs, submit inquiries and begin registration. Applicant is a restricted account state, not an administrative role. Multi-role staff access must be explicit. Management is read-only for business records by default. Mentors cannot access unrelated batches. Every operation checks permission and object scope at server boundary.

## 3. Proposed implementation defaults and decision points

The original architecture left several policies configurable; use these **proposed defaults** for development and make them settings, not immutable business rules. Confirm production values with owner before launch.

| Topic | Initial choice |
|---|---|
| Company | One organization; future multi-tenancy out of scope |
| Authentication | Verified email + password; phone is contact data; authenticator-based MFA is deferred |
| Timezone | Asia/Kolkata; store UTC instants plus batch-local work date |
| Check-in | Mandatory self check-in on scheduled workdays; default time-window verification; optional checkout/QR/network controls |
| Demo schedule | Mon–Fri, 10:00–19:00, check-in opens 09:45, grace to 10:15, cutoff 12:00; per-batch configurable |
| Attendance percentage | (present + late) / eligible finalized working days × 100; approved leave/holiday excluded by default, show policy and denominator; no denominator = N/A |
| File limits | Proposed resume 10 MB; learning/assignment/project files 100 MB each, configurable quotas; scan provider/real limits to be verified |
| Assignments | Late submission flagged if allowed; otherwise reject after deadline; preserve attempts |
| Curriculum | Published immutable version; batch overrides through new version/schedule, not overwrite |
| Evaluation | Example weights attendance 15%, assignments 25%, assessments 20%, projects 30%, conduct 10%; editable by course, total 100%; missing evidence flagged, not silently zero |
| Reports | CSV/Excel plus print/PDF where relevant; scoped data and export audit |
| Hosting | Vercel Node runtime proposed; Neon PostgreSQL and Neon Object Storage; Reloop for transactional email; scanner selection pending |

No mandatory GPS/biometric attendance, payment collection, WhatsApp, AI grading, automatic code execution, discussion forum, college portal, GitHub activity sync, or SaaS tenancy in initial scope. GitHub links are supported. Optional network/rotating QR verification can be added as batch policy without making it mandatory; if enabled, validate on server, never imply device or physical presence is proven by time-only check-in.

## 4. Feature requirements (canonical IDs)

### F01 — Authentication and account lifecycle [Phase 1]
**Actors:** all users, admin. **Routes:** `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/application/status`, workspace entry, account security.

- Email/password registration and email verification; staff invitation and acceptance; reset and secure session/logout. Reject duplicate normalized emails; allow recovery instead of duplicate account. Never use phone number as permanent password.
- Applicant may sign in before approval but only see own draft/status. Approved active enrollment unlocks intern workspace. Suspended users are blocked; completed interns retain approved historical read access. Resolve role landing from actual grants/status, not client-supplied role.
- Admin controls invitations, activation/suspension and session revocation; rate limits and non-enumerating auth responses.

**Acceptance:** unverified/pending account cannot open intern-only URL/action; cross-role access denied; staff invitation/reset/verification work; logout and suspension revoke access; expired token rejected.

### F02 — System configuration and staff access [Phases 1, 6]
**Actors:** authorized admin. **Routes:** `/admin/settings`, `/admin/staff`, `/admin/roles`, `/admin/audit`.

- Organization branding, internship ID format, academic years, college/university master, registration fields, course categories, upload limits, notification/document templates, evaluation defaults, retention policy.
- Invite staff, assign/revoke permissions and mentor-batch responsibility; controlled bootstrap super-admin. Never allow unauthorized grant of elevated permissions. Configurable field definitions support type, required/optional, order, help and visibility; version form schema so old applications remain readable.
- Feature availability controls may hide optional modules but must not invalidate historical records. Audit important changes. Settings with external dependencies show actual readiness, not fake connected state.

**Acceptance:** new custom field appears in applicable registration form; old submitted record unchanged; unauthorized staff cannot elevate; config validation and audit entries work.

### F03 — Course and batch preparation [Phase 2]
**Actors:** admin, permitted mentor. **Routes:** `/admin/courses`, `/admin/courses/new`, `/admin/courses/[id]`, `/admin/batches`, `/admin/batches/[id]`, public `/programs/[slug]`.

- Course CRUD/archive/duplicate: title, category, description, duration, objectives, prerequisites, technology stack, completion rules, thumbnail, status, registration window. Public only sees published/available programs.
- Batch CRUD/archive/duplicate: course, unique label, start/end, capacity, mode (onsite/remote/hybrid), timezone, recurring schedule, holidays, policy and mentors. Pin published curriculum version before activating/enrolling; Phase 2 includes minimal draft/publish scaffold, expanded F09 editor in Phase 3.
- Batch statuses draft/upcoming/active/completed/archived. Validate dates, capacity and linked references; cannot archive with unresolved active enrollments unless authorized closure/transfer completed. Duplicate copies configuration, not interns or results.

**Acceptance:** two batches share course but differ schedules; draft not public; full/closed batch cannot accept inappropriate enrollment; archive retains history.

### F04 — Inquiry CRM [Phase 2]
**Actors:** public, admin/HR. **Routes:** `/inquiry`, `/admin/inquiries`, `/admin/inquiries/[id]`.

- Public and manual capture: name, email/phone, college, interested course, source, message, consent. Rate limit and validate. Acknowledge with reference.
- Assign owner, record chronological notes/contact events, schedule follow-ups; status new/contacted/interested/registered/enrolled/closed with reason. Filter by source, owner, course, date, next follow-up and status.
- Convert/link to existing or new application without creating duplicate person. Public inquiry never grants access or staff role. Track conversion timestamps.

**Acceptance:** public inquiry arrives in admin queue; follow-up appears on due list; conversion links correct application and preserves history; duplicates are flagged for review.

### F05 — Multi-step internship registration [Phase 2]
**Actors:** applicant. **Routes:** `/apply`, `/application`, `/application/status`.

1. Personal: full name, email, phone, relevant contact/address fields, optional photo/DOB only when required.
2. Education: college/university, degree, branch, semester, graduation year, CGPA if applicable.
3. Professional: skills, experience, GitHub/LinkedIn/portfolio, resume.
4. Internship preferences: course, preferred batch, mode, duration/joining date where applicable.
5. Documents/declaration: required files, consent, review and submit.

- Save server-side draft and resume; back/continue without data loss. Validate step and final submission against versioned schema; email verification required before submit. Private upload intents/scans use F12/F15 file subsystem (basic shared implementation in Phase 2).
- Submission freezes reviewed version, issues reference and queues pending review. Revision opens only permitted changes or full form as authorized; resubmit new application revision. Rejected applicant can reapply only according to policy.

**Acceptance:** reload resumes draft; invalid/unverified submission denied; required clean documents enforced; duplicate submit returns same reference; pending applicant only sees status; revisions retained.

### F06 — Application review and approval [Phase 2]
**Actors:** admin/HR. **Routes:** `/admin/applications`, `/admin/applications/[id]`.

- Filter pending/revision/approved/rejected by course, batch, college, date; inspect submitted version, documents and internal notes. Approve, reject with reason, request corrections; record reviewer/time and notify applicant with safe feedback.
- Approval requires verified applicant, complete application, eligible batch, capacity and mentor assignment. Atomic transaction: lock relevant records, create/reuse profile and intern ID, create enrollment, mark approved, audit, enqueue notification. No duplicate enrollment from double-click/race. Bulk processing reports per-item success/failure.
- Rejection and correction do not activate access. Do not expose internal evaluation notes to applicant.

**Acceptance:** simultaneous approvals cannot overfill batch or duplicate enrollment; requested changes visible and resubmittable; successful approval opens authorized dashboard; historical decisions visible.

### F07 — Central intern directory and profiles [Phase 2]
**Actors:** intern, admin; mentor/management scoped read. **Routes:** `/intern/profile`, `/admin/interns`, `/admin/interns/[id]`, `/mentor/interns/[id]`, `/management/interns`.

- Permanent profile: personal, education, skills, professional links, documents, enrollment history, later linked progress/attendance/projects/assessments/feedback/certificates. Intern edits allowed fields; verified email/identity changes require controlled workflow. Preserve historical admission snapshots.
- Search/filter name, intern ID, course, batch, college, year and status. Paginated results, authorized export. Duplicate review by normalized identity; no destructive automatic merges.
- Internal notes and sensitive files visible only to granted staff; management default limited fields.

**Acceptance:** returning intern retains same identity and new enrollment; history and previous documents/results accessible with proper scope; intern A cannot view B; mentor A cannot see unrelated batch B.

### F08 — Enrollment and onboarding [Phase 2]
**Actors:** admin, mentor, intern. **Routes:** `/intern`, `/intern/onboarding`, `/intern/enrollments`, `/admin/batches/[id]/enrollments`, `/mentor/batches/[id]`.

- Assign confirmed enrollment; joining instructions, dates, mentor, schedule, rules, required documents and first activity. Intern acknowledges onboarding; dashboard shows current enrollment selector when multiple allowed.
- Enrollment states upcoming/active/on_hold/extended/completed/discontinued/terminated. Admin transfer to eligible batch with capacity, preserve previous batch allocation and past curriculum/attendance/work records; effective-dated mapping where needed. Extension records old/new dates and reason. Suspension blocks new activity without deleting history.
- Dashboard links current course and upcoming work as modules land; hide not-yet-implemented module nav during phased development, enable all by final release.

**Acceptance:** approval leads to onboarding; active enrollment scope is consistent; transfer and extension maintain prior history; completed enrollment cannot accept ordinary new submissions.

### F09 — Curriculum authoring and publishing [Phase 3]
**Actors:** admin, authorized mentor. **Routes:** `/admin/courses/[id]/curriculum`, `/mentor/batches/[id]/curriculum`.

- Flexible ordered hierarchy weeks/days/modules/topics (parent-child structure or explicit levels), no hardcoded number of weeks. CRUD/reorder, copy/import Markdown, title, objectives, Markdown/code examples, safe links, video references and private files. Reusable templates.
- Draft → review → publish immutable version. Editing published version creates new draft; batch pins version and can have release-date/schedule overrides. Preserve past learning completion by stable versioned item IDs; migration between versions explicit and audited.
- Scheduled unlock evaluated on read; required versus optional topics; preview as intern; no draft content leak. Mentor may author only assigned batch/course scope and publish only with permission.

**Acceptance:** publish v2 while prior batch still sees v1; locked lesson not accessible via direct URL; Markdown sanitized; reorder persists; private resource authorization works.

### F10 — Intern learning experience [Phase 3]
**Actors:** intern, mentor. **Routes:** `/intern/learning`, `/intern/learning/[lessonId]`.

- Course overview, week/day/topic navigation, current/next lesson, resources, code snippets, learning checklist, mark complete, released/locked status. Persist completion per enrollment and curriculum item.
- Compute progress using required applicable items and show numerator/denominator; distinguish no items from 0% completed. Mentor sees assigned learner progress and missing items.
- Learning page supports text/code-first content, not mandatory videos. Archived completed enrollment retains authorized historical lesson view.

**Acceptance:** marking complete survives reload and is idempotent; unreleased/unallocated lesson access blocked; progress changes only after valid completion; mobile navigation works.

### F11 — Assignment creation and allocation [Phase 3]
**Actors:** admin, mentor. **Routes:** `/admin/assignments`, `/mentor/assignments`, create/detail routes.

- Create draft assignment: title, instructions, difficulty, references, curriculum association, accepted deliverable types, max marks/rubric, publish/open dates, due date, late policy, attempt/revision rules.
- Allocate to batch, explicit group or selected interns using enrollment IDs; materialize allocation so later membership changes do not silently alter history. Publish and notify; update future deadlines with history; archive/cancel responsibly.
- Staff sees allocated count, pending/submitted/reviewed/overdue states; intern sees only own allocations.

**Acceptance:** assigned users see task, unassigned do not; invalid deadline/rubric rejected; publish creates correct allocations and notification; archived task preserves results.

### F12 — Task submission and review [Phase 3]
**Actors:** intern, mentor/admin. **Routes:** `/intern/assignments`, `/intern/assignments/[id]`, `/mentor/reviews`, `/mentor/reviews/[id]` (admin equivalent).

- Intern opens task, reads instructions/deadline, saves draft deliverables (text/link/ZIP/PDF/allowed file types), uploads via shared private file pipeline, submits explicitly after required artifacts are clean and verified. Server records submission timestamp, attempt number and late flag; enforce attempt limits and cutoff.
- Workflow assigned → in progress → submitted → under review → accepted/completed OR revision requested → new submitted attempt. Overdue is derived flag, not destructive state. Preserve original attempts. Staff applies rubric, marks, shared feedback and separate internal notes, requests correction/new deadline or publishes result.
- Reviewer queue filters batch, assignment, status, date; review clean files safely; avoid executing submitted code. Intern sees published marks/feedback only.

**Acceptance:** duplicate submit creates no extra attempt; malformed/oversized/unsafe/unscanned object cannot submit; expired signed URL retry works; revision history retained; unpublished grades hidden; cross-scope download denied.

### F13 — Project library and allocation [Phase 4]
**Actors:** admin, mentor. **Routes:** `/admin/project-library`, `/admin/projects`, `/mentor/projects`, project create/detail routes.

- Reusable templates with category (automation, web, AI, scraping, extension etc.), description, goals, stack, difficulty, references, deliverables, default milestones and rubric. Duplicate/version without changing active instance.
- Create project instance for individual/team/batch groups, assign enrolled members and mentor, dates, roles/responsibilities, milestones, required deliverables and evaluation criteria. Batch/team creation validates scope. Keep template separate from project instance.

**Acceptance:** reusable template can generate two independent instances; unauthorized/unallocated members denied; milestone due dates/rubrics validated.

### F14 — Project workspace and progress [Phase 4]
**Actors:** intern, mentor/admin. **Routes:** `/intern/projects`, `/intern/projects/[id]`, `/mentor/projects/[id]`.

- Members, requirements, milestone ownership/status/deadline, activity notes, screenshots, GitHub/demo links, blocker reporting and resolution, mentor comments. Progress based on completed applicable milestones, optionally weighted with clear denominator. Milestone changes preserve history.
- Team members see only shared project workspace, not each other's private student records. Track individual contribution via updates/responsibility/evaluation; no chat infrastructure required.
- Mentor filters delayed milestones/blockers, reviews updates and requests corrections. Project states draft/assigned/in_progress/submitted/revision_requested/completed/archived (plus cancellation if authorized); overdue derived separately.

**Acceptance:** team sees shared milestone update; nonmember cannot access; blocker notification and resolution recorded; completed milestone count consistent across dashboard and workspace.

### F15 — Project deliverables and final review [Phase 4]
**Actors:** intern, mentor/admin. **Routes:** `/intern/projects/[id]/submissions`, `/mentor/projects/[id]/review`.

- Upload source ZIP, README, docs, screenshots, repo/demo links according to project requirements. Reuse secure F12 file pipeline with project-specific scope/quota; immutable project submission attempts. No `node_modules`, secrets or unsafe archive processing on app host; communicate allowed packaging.
- Final submit → reviewer queue → demo/viva record → rubric and individual contribution → approve or reopen with revision deadline. Published evaluation feeds performance and completion. Preserve team artifact history and individual feedback visibility.

**Acceptance:** valid clean files/link submit; unscanned artifact denied; mentor reviews only own batch; revision retains prior attempt; final approval locks normal editing and updates project completion.

### F16 — Daily attendance and leave [Phase 3]
**Actors:** intern, mentor/admin. **Routes:** `/intern/attendance`, `/intern/attendance/leave`, `/intern/attendance/corrections`, `/mentor/attendance`, `/admin/attendance`.

- Configure batch workdays, timezone, holidays, session start/end, check-in open/grace/cutoff, optional checkout and verification mode. Check-in is prominently available on dashboard and attendance page. Display batch-local schedule; server clock is authoritative.
- Check-in service validates session, active enrollment, date, working day, leave/holiday, allowed time and policy. Insert unique enrollment/work_date atomically; return existing on repeat. Present through grace, late after grace and within window; optional pending verification. Before/after window return actionable reason and correction option; no browser timestamp trust. Pending verification does not count as finalized present until confirmed.
- Optional checkout captures server time once for valid check-in; never modify original timestamp. Scheduled cutoff inserts absent only for eligible missing records; idempotent across reruns; approved leave/holidays excluded. Use transaction locks or constraints for race with check-in/leave. Handle job delay and no schedule.
- Intern history/calendar, attendance percentage, present/late/absent/leave totals, leave request (date range, reason), correction request (date, reason/evidence). Mentor/admin verifies, approves/rejects leave/corrections with reason and audit. Manual/bulk marking preserves raw check-in/out and effective status history. Resolve conflicts before final attendance reports.

```mermaid
flowchart TD
  A[Intern clicks check-in] --> B{Active enrollment and working day?}
  B -->|No| X[Explain holiday / leave / inactive]
  B -->|Yes| C{Existing attendance?}
  C -->|Yes| D[Return existing or correction path]
  C -->|No| E{Within window and verification policy?}
  E -->|No| F[Show reason / request correction]
  E -->|Yes| G[Atomic insert with server timestamp]
  G --> H[Present / late / pending verification]
  H --> I[Refresh history and attendance summary]
```

**Acceptance:** duplicate simultaneous check-ins create one row; correct boundary tests before/open/grace/cutoff; weekend/holiday/leave excluded; unauthorized and inactive denied; cron reruns safe; late/absent rules correct; manual correction audit keeps original; timezone test across UTC midnight; mobile check-in functional.

### F17 — Assessments and testing [Phase 4]
**Actors:** mentor/admin, intern. **Routes:** `/admin/assessments`, `/mentor/assessments`, `/intern/assessments`, `/intern/assessments/[id]/attempt`.

- Question bank with MCQ, descriptive, debugging, coding (text/file/link), practical/viva. Version questions and rubric. Configure availability, duration, attempt limit, marks, pass threshold, eligible allocations. Publish immutable attempt blueprint; hide answer keys from client until allowed.
- Intern starts eligible attempt; server deadline, save answers, resume where permitted, submit/expire according to policy. Autosave with clear state; server enforces time/attempt limit. MCQ scoring server-side; manually review descriptive/code/viva. No code execution. Publish results/feedback separately from grading drafts.

**Acceptance:** client timer manipulation cannot extend attempt; no correct answers leaked; objective score correct; manual grades bounded; unpublished results hidden; attempt/version history preserved.

### F18 — Performance and mentor feedback [Phase 5]
**Actors:** mentor/admin, intern. **Routes:** `/intern/performance`, `/mentor/interns/[id]/performance`, `/admin/performance`.

- Configurable course rubric combines attendance, tasks, assessments, projects and conduct; valid weights total 100%. Compute score from finalized evidence, clearly expose missing components/provisional result. Version evaluation criteria and store published score snapshot with components and date.
- Weekly feedback: strengths, improvements, action items, conduct score if applicable, internal vs intern-visible notes. Mentor final recommendation completion/extension/hiring; admin reviews. Corrections audited and republished; never overwrite original evaluation invisibly.

**Acceptance:** weighted score reproducible from evidence; missing component not silently zero; mentor scope respected; private notes hidden; published result immutable snapshot or audited revision.

### F19 — Announcements and notifications [Phases 1–6]
**Actors:** admin, mentor, all recipients. **Routes:** `/intern/notifications`, `/mentor/notifications`, `/admin/announcements`, role-specific announcement/notification pages.

- Shared in-app notification/outbox foundation in Phase 1/2. Event notifications for approval, revisions, batch changes, lessons, tasks, deadline reminders, project blockers/reviews, leave/correction, assessment results, completion/certificates. Deep links respect current permission. Read/unread and mark all read scoped to recipient.
- Announcements company/course/batch, schedule/publish/archive, attachments and audience; mentor restricted to assigned batches. Email verification/reset plus selected transactional notifications with templates, preferences where appropriate and delivery status. Email after transaction; retries idempotent, no duplicate bulk notifications.

**Acceptance:** correct recipients only, no private note leakage, read state persists, retry after failure does not duplicate logical event; actual email service verified before release.

### F20 — Documents and certificates [Phase 5]
**Actors:** admin, intern. **Routes:** `/intern/documents`, `/admin/documents`, `/admin/certificates`, optional `/verify/[certificateId]`.

- Manage resume/college documents, offer/joining letters, performance report, completion and recommendation letter. Templates with allowed placeholders (name, course, dates, ID); generate printable/PDF output, preview and issue via authorized action. Store private artifact and immutable issuance metadata.
- Certificate only after approved completion; unique certificate ID, optional QR/public verification returning minimal consent-appropriate data. Revoke/reissue preserves history and status; downloads require own authorized record.

**Acceptance:** no certificate before completion; PDF fields correct; unique ID and audit; revoked version not presented as valid; access denied across interns.

### F21 — Closure and alumni [Phase 5]
**Actors:** intern, mentor, admin. **Routes:** `/intern/completion`, `/admin/completion`, `/admin/alumni`, archived enrollment view.

- Review configurable eligibility: required curriculum, attendance threshold, assignments, projects, assessment/viva, final feedback. Show missing blockers; mentor recommendation; intern feedback. Admin approves completion or extends, discontinues/terminates with reason. Explicit authorized override only if policy permits and audited.
- Close enrollment transaction, freeze ordinary write access, trigger certificate workflow, retain all prior evidence and history. Archive finished batch only after unresolved enrollments addressed. Alumni directory, hiring recommendation/outcome and re-enrollment using same profile.

**Acceptance:** incomplete enrollment blocked with reasons; completion preserves scores/submissions; extension keeps history; alumni can download own documents and re-enroll without duplicate identity.

### F22 — Management dashboard and analytics [Phase 5]
**Actors:** management/admin. **Routes:** `/management`, `/management/batches`, `/management/projects`, `/management/performance`, `/management/inquiries`, `/management/mentors`.

- Real SQL aggregate KPIs: inquiries, pending applications, active interns/enrollments, ongoing batches, project progress, completion, hiring conversion; clarify distinct people vs enrollments. Date/course/batch/college filters, cohort and year comparisons, overdue reviews, mentor workload, drill-down to authorized detail. Define numerator/denominator and status filter for each metric; zero vs unavailable distinct.
- Read-only interface except own preferences and authorized export. No exposure of raw resumes, contact info or internal notes unless expressly permitted.

**Acceptance:** seeded dataset aggregates match independent query; filters affect all related cards/charts; management mutation endpoint denied; minimal data returned; desktop/mobile usable.

### F23 — Reports, exports and history [Phases 5–6]
**Actors:** admin, management, mentor scoped. **Routes:** `/admin/reports`, `/management/reports`, `/mentor/reports`, historical batch detail.

- Enrollment, attendance, assignment, project, assessment, performance, inquiry and historical cohort reports. Filters, preview, CSV/Excel and printable/PDF where relevant; preserve timezone, column labels, reporting period, generated time and scope. Paginate preview; cap or chunk large exports.
- Apply identical query scopes to report and export, redact unauthorized columns, escape CSV formula injection, audit requester/report/filters/count. Archived curriculum, submissions, results and certificates stay readable to authorized users.

**Acceptance:** exports reconcile with filtered report, restricted columns absent, formula injection safe, export audit recorded, historical records retained.

### F24 — Security, integrity and maintenance [All phases; final gate Phase 6]
**Actors:** admin/system. **Routes:** authorized settings/audit/health operations; protected job routes.

- Implement `agents_rules.md` security, data invariants, upload scanning, session and object scope, audit, backup, migrations, indexing, outbox, retention, orphan cleanup, error monitoring and schedule recovery. Staff sees relevant audit history; no secret/raw PII logs. Health check discloses minimal operational data.
- Test concurrency, authorization, data restore, mobile, accessibility and performance. Document actual provider limits and policy decisions; do not claim production readiness before real integration verification.

**Acceptance:** complete role isolation suite; duplicate attendance and approval race tests; upload quarantine/download denial; jobs idempotent; restore drill succeeds; CI and release gates pass.

## 5. Logical data model (implementation guide, not fixed physical schema)

| Domain | Suggested entities |
|---|---|
| Auth/config | users, accounts, sessions, verifications, roles, permissions, role grants, staff invitations, settings, registration form versions, colleges |
| Admissions | inquiries, inquiry activities/followups, applications, application revisions, decisions, intern profiles, education, skills |
| Courses/batches | courses, curriculum versions, curriculum nodes/resources, batches, batch mentors, schedules/holidays, enrollments, enrollment history, lesson progress |
| Tasks/projects | assignments, allocations, task submissions, task reviews, project templates, projects, members, milestones, updates, blockers, project submissions, reviews |
| Shared files | upload intents, files/scan status, task/project/document file links |
| Attendance | attendance records, leave requests, correction requests, attendance changes |
| Assessment/performance | question bank/versions, assessments, allocations, attempts, answers, grades, rubrics, feedback, performance snapshots |
| Operations | announcements, notifications, outbox/jobs, document templates, issued documents/certificates, completion decisions, audit events, export logs |

Keep core relationships relational; use consistent IDs/FKs and constraints. Each batch belongs to course; each enrollment belongs to profile/batch; attendance, learning progress and task allocations reference enrollment; project membership references enrollment; submissions link immutable attempts and clean files; published evaluations link correct enrollment/attempt. Exact table count depends on chosen normalization and auth adapter. No single all-purpose intern JSON record.

## 6. Required cross-role journeys for QA

- **Applicant → intern:** public inquiry → application draft → email verified → docs → submit → admin correction → resubmit → approve → batch onboarding → intern dashboard.
- **Daily learning:** intern check-in → access released lesson → mark completion → assignment submission → mentor revision → new attempt → grade published.
- **Project:** admin creates template → mentor allocates team → intern milestones/blocker → clean ZIP/link submit → mentor demo and review → revision or approval → final score.
- **Attendance:** successful check-in, duplicate, early/late/closed window, holiday, approved leave, missed check-in cutoff, correction request, mentor verifies and audit visible.
- **Assessment:** mentor publishes → intern timed attempt → auto/manual grading → published result → performance snapshot.
- **Completion:** mentor recommends → admin verifies eligibility → complete/extend → issue certificate → alumni read → new enrollment; management sees scoped aggregate and export.
- **Negative:** other intern's IDs, other mentor's batch, management attempted mutation, pending/suspended account, direct private file link, expired upload, malicious archive, race approvals, repeated jobs, unauthorized export.

All journeys require actual persistence and server enforcement, not simply navigation between UI screens.
