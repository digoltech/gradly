# Gradly | Six-phase development timeline

**Version:** 1.0 · **Scope:** full website from blank repository to production handoff · **Method:** dependency-aware vertical slices with verified phase gates

Read `agents_rules.md`, `project_features.md` and `ui_guidelines.md` before implementation. The phase numbers are execution order, not feature priority labels. Every feature F01–F24 must be verified by the end of Phase 6. Do not replace functionality with mock pages to meet an estimate.

## 1. Timeline at a glance

Planning estimate for one experienced full-stack developer working full-time with AI assistance. A working day is estimated at roughly 6–8 focused hours. External approvals, service setup, scan provider selection, production data import and stakeholder availability can increase elapsed duration. No fixed deadline was supplied; this is a proposed allocation, not a guaranteed schedule.

| Phase | Focus | Effort | Working days | Main output |
|---|---|---:|---|---|
| 1 | Architecture, design foundation, identity and security | 7 days | 1–7 | Secure role-aware application shell |
| 2 | Admissions, intern database, course/batch operations | 9 days | 8–16 | Applicant becomes active enrolled intern |
| 3 | Curriculum, assignments, files and daily attendance | 11 days | 17–27 | Operational daily intern and mentor workspace |
| 4 | Project workspaces, submissions and assessments | 9 days | 28–36 | End-to-end work and evaluation pipelines |
| 5 | Performance, documents, closure and management | 9 days | 37–45 | Complete internship lifecycle and reporting |
| 6 | Integration, security, QA, optimization, deployment | 8 days | 46–53 | Verified release and operational handoff |
| **Total** | **Complete baseline scope** | **53 days** | **~11 working weeks** | **Production candidate after all gates pass** |

This estimate is deliberately broader than the earlier rough 42-day plan because it includes all 24 macro features, dual-theme/mobile QA, secure scan pipeline, assessments, historical reporting and release verification. A shorter MVP is possible only by explicitly deferring scope; do not silently cut features. Re-estimate after Phase 1 when actual dependencies and staffing are known.

```mermaid
flowchart LR
  P1[1. Foundation] --> P2[2. Admissions]
  P2 --> P3[3. Daily operations]
  P3 --> P4[4. Projects and assessments]
  P4 --> P5[5. Completion and reports]
  P5 --> P6[6. Production readiness]
```

## 2. Phase 1 — Foundation, authentication and design system

**Days 1–7 | F01, F02 foundation, F19 foundation, F24 foundation**

**Objective:** Establish a secure, typed, modular application with real auth, migrations and an approved Gradly responsive design foundation. No fake backend.

| Days | Work package | Concrete output |
|---|---|---|
| 1 | Review references, decisions, repository; scaffold Next.js/TypeScript, package manager, environment, CI baseline | Working local app, setup README, implementation-status log, pinned dependencies |
| 2 | Neon connection, Drizzle schema and migrations for identity, roles, settings, audit/outbox; isolated seed/test DB | Version-controlled migrations, reproducible seed and DB connectivity |
| 3–4 | Better Auth setup, email verification/reset, staff invites, account states, session and permission/object-scope helpers | Real auth routes, secure role landing, first admin bootstrap |
| 5 | Gradly logo/assets, token integration, typography, light/dark/system, responsive app shell and navigation | Shared layouts and role-aware menu |
| 6 | Shared buttons/forms/tables/dialogs/errors/loading/empty, staff roles and base settings | Reusable components, settings and staff management |
| 7 | Notification/outbox base, auth/role tests, screenshots, lint/types/build | Phase 1 evidence and resolved foundational risks |

**Tasks:** Implement public landing/placeholder-free minimal catalog entry, login/register/verify/reset/status pages and protected workspace shells. Workspace shells display only implemented actions; no fake metrics. Establish server-only DB imports, environment validation, safe error handling and audit patterns. Set up the private Neon Object Storage and scanning/email provider contracts; verify credentials or record blockers. No production secret in source. Use role-scoped test accounts, two batches once data exists.

**Gate:** Valid login/logout/verification/reset, pending applicant restricted, staff invitation verified, unauthorized URL/action denied, theme and responsive shell verified, migration runs on fresh DB, lint/types/tests/build pass. If email delivery cannot be verified because credentials absent, record as blocked, not complete.

## 3. Phase 2 — Admissions, courses, batches and intern management

**Days 8–16 | F03–F08, F02 configuration, F19 admission events, F24**

**Objective:** A real applicant can inquire, register, submit documents, be approved into a valid batch and enter a personal workspace.

| Days | Work package | Concrete output |
|---|---|---|
| 8–9 | Course master, minimal curriculum draft/publish version scaffold, batch schedules/capacity/mentor assignment, catalog | Admin course/batch CRUD, published programs, valid enrollment targets |
| 10 | Inquiry CRM, public inquiry, ownership/follow-up/status/conversion | Inquiry pipeline and follow-up list |
| 11–12 | Multi-step registration, versioned form configuration, private document upload, scan/finalization | Saved drafts, clean documents, submitted application reference |
| 13 | Application review, correction/rejection, transactional approval, capacity locking | Admin review queue, decision audit, enrollment activation |
| 14 | Intern directory/profile, filters, history and internal notes | Permanent intern record, scoped profile views |
| 15 | Enrollment onboarding, transfer/extension, batch detail, initial dashboard | Active intern and mentor batch workspace |
| 16 | E2E admission journey, concurrency, permission and upload tests; mobile screenshots | Phase 2 gate and evidence |

**Tasks:** Use the five-step registration UI and admin approvals reference. Build configurable registration fields/college master and versioning. Implement shared upload intent/private quarantine early, because registration already requires documents; extend in Phase 3. Build inquiry conversion without duplicate profiles. Support two independent batches on same course. Use atomic approval with exactly one enrollment. Record every decision and notify applicant after commit. Staff/internal notes stay private. Phase 2's simple curriculum publishing is sufficient for assigning a real version; full editor comes in Phase 3.

**Gate:** Inquiry-to-application conversion, draft resume, verify/upload/submit, correction/resubmit, approve/reject, capacity race, duplicate approval, onboarding, profile update, transfer history, scoped directory all tested. Real document upload/download and quarantine verified; if scan provider blocked, no unscanned document exposed. Pending applicant cannot access intern dashboard before approval.

## 4. Phase 3 — Daily attendance, curriculum and assignments

**Days 17–27 | F09–F12, F16, F19 daily events, F24**

**Objective:** Intern can check in daily, complete lessons and submit tasks; mentor can manage curriculum, attendance and assignment reviews.

| Days | Work package | Concrete output |
|---|---|---|
| 17–18 | Full curriculum editor, hierarchy, safe Markdown/resources, version publish/reorder, schedule | Reusable curriculum and batch-specific release |
| 19 | Intern lesson workspace, completion and progress, mentor tracking | Learning pages with real progress |
| 20–21 | Batch attendance policy, self check-in, history/calendar, cutoff job, optional checkout | Daily attendance and duplicate-safe service |
| 22 | Leave, correction, mentor verification, manual/bulk marking and audit | Attendance exception workflow |
| 23 | Assignment creation, allocation, deadline, rubric and notification | Real published task list |
| 24–25 | ZIP/PDF/link/text submission, signed Neon Object Storage upload, scans, immutable attempts | Submission UI and secure file flow |
| 26 | Mentor review queue, marks, feedback, revision/resubmission; intern result | End-to-end assignment review |
| 27 | Integration tests, boundary/concurrency tests, screenshots, responsive dashboard completion | Phase 3 gate |

**Tasks:** Implement the dashboard signature cards from UI kit; project card is omitted until project module is functional (do not fabricate active project). Mobile check-in first. Test server time and batch timezone; protect against duplicate submissions/check-ins. Attendance status rules follow F16. Job can catch up after missed execution. Version curricula and retain prior lesson progress. Assignment review publishes grade separately; use actual safe private download and retryable upload. Notifications include deadlines and review events.

**Gate:** Active intern check-in persists after reload; repeated simultaneous check-in one record; early/late/cutoff/holiday/leave rules correct; mentor can correct with audit; old curriculum retained; locked lesson denied; allocation scope correct; upload clean/invalid/expired cases tested; mentor revision creates next attempt, published grade visible only to correct intern. Verify full mobile flow and both themes.

## 5. Phase 4 — Project management and assessments

**Days 28–36 | F13–F15, F17, F19 project/assessment events, F24**

**Objective:** Complete individual/team project workflow and configurable assessments without automatic execution of untrusted code.

| Days | Work package | Concrete output |
|---|---|---|
| 28 | Project template library, categories, deliverables, rubric | Reusable project library |
| 29–30 | Project instance, individual/team allocations, member scope, milestones | Staff project management and intern workspace |
| 31 | Updates, blockers, ownership and progress | Mentor monitoring and project activity |
| 32 | Final ZIP/link/doc submissions, demo/viva, rubric, revision and approval | Complete project evaluation pipeline |
| 33 | Question bank, question versions, assessment creation/scheduling | MCQ/descriptive/debugging/coding/viva assessment editor |
| 34 | Timed attempt, autosave, expiry/submission, attempt history | Intern assessment experience |
| 35 | MCQ scoring, manual review, publish results, grade validation | Assessment evaluation and result view |
| 36 | E2E individual/team project and timed assessment, role/security/UX tests | Phase 4 gate |

**Tasks:** Reuse private file pipeline and rubric components. Project template edits never change assigned instances. Members share only project workspace, not private profiles. Include contribution records and blocker resolution. Use server-based assessment deadline, never trust client timer or expose answer key. No automatic code execution, plagiarism or AI scoring. Populate real project card on dashboard and integrate notification/review queue.

**Gate:** Template reused independently, team/member scope isolation, milestone progress accurate, blocker resolved, final submission and revision retained, demo score published, timed attempt cannot be extended by client, MCQ graded correctly, manual marks bounded, answers/results hidden until permitted, desktop/mobile flows pass.

## 6. Phase 5 — Performance, completion, certificates and management

**Days 37–45 | F18, F20–F23, F19 announcements and closure, F24**

**Objective:** End internship with auditable performance and certificates; give management real, read-only, scoped oversight across all batches and years.

| Days | Work package | Concrete output |
|---|---|---|
| 37–38 | Course rubric weights, performance evidence, provisional/published scorecards, weekly feedback | Intern/mentor/admin performance workspaces |
| 39 | Completion eligibility, recommendations, final feedback, extension/discontinuation | Admin completion queue and decision workflow |
| 40 | Document templates, joining/offer/completion PDFs, issuance/revoke/reissue | Private documents and certificate history |
| 41 | Alumni/history/re-enrollment, archive batch, hiring outcomes | Historical intern and batch directory |
| 42 | Announcements and complete notification preferences/status, delivery | Company/course/batch communications |
| 43 | Management KPI queries, filters, charts, drill-down | Real management analytics dashboard |
| 44 | Reports, CSV/Excel/print/PDF, scoped exports and audit | Operational and management reporting |
| 45 | End-to-end closure/history/re-enrollment, export reconciliation, UI review | Phase 5 gate |

**Tasks:** Distinguish active people vs enrollment count, completion denominator, missing performance evidence and actual finalized results. Store evaluation snapshots, don't overwrite old marks. Certificate issuance follows approved completion. Preserve historical versions and submissions. Management has no business mutation endpoints; permitted exports and own preferences only. Report filters and export scopes identical; escape CSV formula cells. Design management charts from UI kit; no hardcoded numbers.

**Gate:** Complete evidence → mentor recommendation → admin completion → certificate issuance → alumni read-only records → re-enrollment tested. Ineligible completion shows blockers, extension preserves history, revoked certificate handled, performance snapshot reproducible, management KPIs reconcile, read-only and export security verified, announcements scoped correctly. At end of Phase 5 all business modules are implemented; Phase 6 verifies release readiness.

## 7. Phase 6 — Integration, security, testing and deployment

**Days 46–53 | F24 final, F02 final settings, F19 delivery, F23 exports, verification of F01–F24**

**Objective:** Deploy only a verified application, not merely a working demo. Resolve critical defects and deliver operational documentation.

| Days | Work package | Concrete output |
|---|---|---|
| 46 | Full requirements traceability and E2E cross-role regression | F01–F24 verified or explicitly blocked matrix |
| 47 | Security review, object/role isolation, session handling, rate limits, file scanning and malicious input tests | Security test evidence and fixes |
| 48 | Data integrity, concurrency, timezone, scheduled job replay, email retry and export testing | Reliable operations and audit verification |
| 49 | Performance profiling, SQL indexes/EXPLAIN, pagination, bundle optimization, agreed workload test | Measured baseline and bottleneck fixes |
| 50 | Desktop/tablet/mobile, light/dark, keyboard, accessibility and visual regression | Responsive and accessible final UI |
| 51 | Staging deploy, migration rehearsal, backup/restore drill, smoke test, rollback procedure | Verified staging and recovery runbook |
| 52 | Stakeholder UAT, resolve critical/high defects, finalize settings and provider limits | Sign-off candidate; unresolved blockers documented |
| 53 | Authorized production migration/deploy, smoke test, job schedule/monitoring, documentation and handoff | Production release if all gates pass; otherwise blocked release report |

**Release checklist (mandatory):**

- [ ] Every F01–F24 has implementation evidence and applicable unit/integration/E2E test evidence; no critical/high unresolved defect.
- [ ] CI passes lint, typecheck, tests and production build; branch preview and staging are isolated from production.
- [ ] Verify current hosting plan, Neon connection/quotas, Neon Object Storage CORS and private buckets, malware scanner, Reloop email, cron cadence, approved timezone/attendance/file policies, secrets and HTTPS.
- [ ] Real file upload/quarantine/clean review/download, auth email, notification retries and cutoff job verified with appropriate test accounts.
- [ ] Database migration and rollback reviewed; backup/restore drill completed against isolated environment; retention/cleanup policies documented.
- [ ] Role permissions, CSRF/origin handling, rate limiting, IDOR, session revocation, XSS, CSV injection, unsafe file and cross-batch tests pass.
- [ ] Accessibility/keyboard/reduced motion, mobile/tablet/desktop and theme tests pass; no known blocking layout defects.
- [ ] Load test with stakeholder-approved volumes; measured timings and capacity documented. Do not assert untested performance SLA.
- [ ] Management/report metrics reconcile; real historical records preserved; demo data absent from production.
- [ ] UAT sign-off, release authorization, deployment smoke tests, monitoring, runbook and handoff accepted.

If production credentials, approved policies, scanner, actual provider integration or deployment approval are missing, do not claim release completed. Deliver a ready candidate and explicit blockers instead.

## 8. Traceability matrix

| Feature | Primary phase | Supporting/final verification |
|---|---:|---|
| F01 Authentication | 1 | 6 |
| F02 Configuration/staff | 1 | 2, 6 |
| F03 Course/batch | 2 | 3, 6 |
| F04 Inquiry CRM | 2 | 5, 6 |
| F05 Registration | 2 | 6 |
| F06 Approval | 2 | 6 |
| F07 Intern directory | 2 | 5, 6 |
| F08 Enrollment/onboarding | 2 | 5, 6 |
| F09 Curriculum authoring | 3 | 2 scaffold, 6 |
| F10 Learning | 3 | 6 |
| F11 Assignment allocation | 3 | 6 |
| F12 Submission/review | 3 | 2 shared files, 6 |
| F13 Project library | 4 | 6 |
| F14 Project workspace | 4 | 6 |
| F15 Project final review | 4 | 6 |
| F16 Attendance/leave | 3 | 6 |
| F17 Assessments | 4 | 6 |
| F18 Performance | 5 | 6 |
| F19 Notifications | 1–5 | 6 |
| F20 Documents/certificates | 5 | 6 |
| F21 Closure/alumni | 5 | 6 |
| F22 Management analytics | 5 | 6 |
| F23 Reports/history | 5 | 6 |
| F24 Security/maintenance | 1–6 | 6 final gate |

## 9. Agent phase handoff template

Update `docs/implementation-status.md` at the end of each phase. Use actual evidence, not aspirational checkmarks.

```markdown
## Phase N — [title]
- Status: not started / in progress / blocked / verified
- Feature IDs implemented:
- Feature IDs still outstanding:
- Routes and role workflows delivered:
- Schema/migrations and configuration changes:
- Commands executed and actual results:
- E2E and security test evidence:
- Desktop/mobile light/dark screenshots:
- Known bugs / missing credentials / decisions:
- Gate outcome and reasons:
- Next phase tasks:
```

Continue from actual verified work, not from the phase number alone. When working in limited context, read the four root files and implementation-status log at the start of every new session. Never skip a failed dependency. Document justified reordering and maintain full feature coverage.

## 10. Suggested first prompt for a coding agent

> Read agents_rules.md, project_features.md, ui_guidelines.md and 6_phase_timeline.md in full, then inspect the repository and references/. Follow the Gradly brand and architecture exactly. Create docs/implementation-status.md, identify current progress and implement Phase 1 as real working functionality with Neon, secure authorization and responsive light/dark UI. Work phase by phase, run the gates, record actual results and continue only when dependencies are verified. Do not use mock success, skip features, expose database credentials, or deploy production without authorization.
