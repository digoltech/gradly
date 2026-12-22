# Gradly | Module flows

Reviewed against the current working tree on **21 December 2026**. All 24 catalogue feature families are expanded into 30 module journeys, including shared file, reporting and operational dependencies. Previous test counts remain historical evidence.

[Reading guide](README.md) · [PDF](pdf/05-module-flows.pdf) · [HTML](html/05-module-flows.html) · [Validation](tools/module-flow-validation.json)

## Navigation, dismissal and saved state

| Surface                  | Forward action                                                         | Back / Cancel / Escape / backdrop                          |
| ------------------------ | ---------------------------------------------------------------------- | ---------------------------------------------------------- |
| Inline action forms      | Explicit save/submit, pending fieldset disabled, action-state feedback | No shared backdrop; unsent edits may be lost               |
| Application steps        | Save valid current step, navigate permitted next URL                   | Revisit saved steps; navigation alone does not save        |
| Export dialog            | Count/limit checks, busy export, download then close                   | Idle dismissal allowed; busy blocks X, Escape and backdrop |
| Assessment               | Autosave versioned answers; inline final confirmation                  | Keep editing before deadline; Back never pauses timer      |
| Published/closed records | Explicit permitted revision/replacement workflow                       | Closing page does not unpublish, revoke or reopen          |

Applicant, intern, mentor, admin and management paths retain identity, ownership and exact-grant boundaries. Each module below explains its own retry and durable effects.

Each numbered journey includes entry, decisions, forward and backward paths, error recovery and durable effects. The diagrams summarize transitions; the accompanying conditions define their limits. A saved operation is not undone by closing its screen. On an uncertain response, read current server state before repeating a mutation.

## 1. Registration, verification, sign-in, recovery and logout

**Entry and forward path.** Public registration creates an account, email verification enables password sign-in, and a successful session returns to an allowed next page or workspace. Forgot password queues a reset link; a valid reset changes the password and revokes sessions. Sign-out ends the session.

```mermaid
flowchart TD
A[Account form] --> B{Active and verified?}
B -->|No| C[Verify email or recover account]
C --> A
B -->|Yes and valid credentials| D[Session and allowed next page]
D --> E[Scoped workspace]
E -->|Logout| A
A -->|Back before submit| F[Unsent changes discarded]
```

**Conditions and alternate paths.** Active status and verified email are checked on protected identity reads. Missing session redirects to login with next destination; unverified identity goes to verification. Invalid fields/credentials and database-backed rate limits stop entry. Verification can be resent; expired reset links require a new request.

**Back, Cancel, backdrop and retry.** Back between account pages changes navigation only. It does not cancel an issued email link. Correct a failed inline form and resubmit. These pages have no common modal backdrop.

**Saved effects.** Better Auth stores accounts, verification/reset records and cookie sessions. Logout removes access, not application or enrollment history.

**Source:** [src/modules/auth/config.ts](../src/modules/auth/config.ts) · [src/modules/auth/server.ts](../src/modules/auth/server.ts) · [src/modules/auth/account-form.tsx](../src/modules/auth/account-form.tsx)

## 2. Workspace grants, invitations and last-admin protection

**Entry and forward path.** Resolve independent admin, mentor and management grants. Landing preference is admin, mentor, management; without staff grants, use applicant/intern pages according to profile. Admin staff actions invite, accept/revoke grants and suspend/reactivate accounts.

```mermaid
flowchart TD
N0["Choose workspace or staff action"]
N1["Check exact grant and last-admin rule"]
N2["Save allowed grant or invitation"]
N3["Scoped workspace and audit"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Each workspace needs its exact grant: admin does not automatically inherit mentor access. Serialized staff changes protect the last active administrator. Invitation acceptance verifies recipient and current invitation state; revocation updates pending invitation delivery.

**Back, Cancel, backdrop and retry.** Switching workspace rechecks the destination grant. Back before saving leaves grants unchanged. After revoke/suspension, refresh permissions; returning to an old page does not restore access.

**Saved effects.** Grants, invitations, account status, audit and outbox changes survive navigation.

**Source:** [src/modules/auth/roles.ts](../src/modules/auth/roles.ts) · [src/modules/auth/server.ts](../src/modules/auth/server.ts) · [src/modules/staff/service.ts](../src/modules/staff/service.ts) · [src/modules/staff/forms.tsx](../src/modules/staff/forms.tsx)

## 3. Account preferences and organization settings

**Entry and forward path.** Authenticated users open account settings; administrators change organization settings, including timezone. Theme controls are separate from operational records.

```mermaid
flowchart TD
N0["Settings page"]
N1["Validate fields and authority"]
N2["Save settings"]
N3["Refresh affected views"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Validate permitted fields and role before save. Timezone feeds date-sensitive calculations. Suspended identities cannot bypass the identity guard through settings.

**Back, Cancel, backdrop and retry.** Inline errors keep the form editable. Back loses unsent changes; saved settings remain. The shared form does not supply a universal unsaved-change or backdrop confirmation.

**Saved effects.** Explicit settings saves persist; changing a theme does not alter scores, enrollment or grants.

**Source:** [src/modules/settings/service.ts](../src/modules/settings/service.ts) · [src/modules/settings/form.tsx](../src/modules/settings/form.tsx) · [src/modules/auth/account-form.tsx](../src/modules/auth/account-form.tsx)

## 4. Public programs, course publication and batches

**Entry and forward path.** Visitors browse published programs. Admins create/edit courses and batches with mentor, capacity, dates, timezone and mode; curriculum publication supplies a version for the batch.

```mermaid
flowchart TD
N0["Catalogue or admin editor"]
N1["Validate course and batch rules"]
N2["Save draft or publish version"]
N3["Available admission options"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Course states are draft/published/archived. Batches include draft/upcoming/active/completed/archived. Admission and approval recheck eligible course/batch, capacity, mentor and dates. Published curriculum is versioned and pinned.

**Back, Cancel, backdrop and retry.** Program-to-catalogue Back is read-only. Abandoning an unsaved form does not publish it; saved drafts remain drafts. Archive is an explicit checked operation.

**Saved effects.** Course/batch records and curriculum versions persist; later admissions re-read eligibility.

**Source:** [src/modules/admissions/catalog.ts](../src/modules/admissions/catalog.ts) · [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/daily/learning.ts](../src/modules/daily/learning.ts)

## 5. Inquiry capture, follow-up and admission conversion

**Entry and forward path.** Visitors submit contact/course interest. Staff read the inquiry queue, record permitted notes/status and connect the lead to registration and application.

```mermaid
flowchart TD
N0["Inquiry form"]
N1["Validate contact and course"]
N2["Record inquiry and follow-up"]
N3["Application then approval"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Validate inquiry fields. An inquiry is not an approved application or enrollment; conversion still needs a verified identity, complete clean application and approval. Approval can mark a linked inquiry enrolled.

**Back, Cancel, backdrop and retry.** Back before Submit loses unsent contact fields. Back after submission does not withdraw the inquiry. After uncertain status changes, reload before retry.

**Saved effects.** Inquiry and staff follow-up persist independently; enrollment exists only after approval.

**Source:** [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/admissions/admin-ui.tsx](../src/modules/admissions/admin-ui.tsx)

## 6. Application draft and previous/next steps

**Entry and forward path.** A verified applicant starts their own application. Four data steps lead to step 5 review; successful step submission persists fields and monotonically advances the maximum reached step.

```mermaid
flowchart TD
A[Own editable application] --> B[Current data step]
B --> C{Save valid?}
C -->|No| B
C -->|Yes| D[Persist step and advance]
D -->|Previous saved step| B
D --> E[Step 5 review]
E -->|Edit before submission| B
B -->|Back without save| F[Only earlier saved data remains]
```

**Conditions and alternate paths.** Only draft/revision applications are editable. Ownership, valid course/batch and permitted step are checked; jumping beyond saved progress is rejected. Validation errors show action-state feedback. Pending disables the fieldset; success can navigate to next URL and refresh.

**Back, Cancel, backdrop and retry.** Previous/Next navigation does not autosave every field. Save before leaving; saved steps can be revisited. Browser Back may discard unsent edits. These are inline forms, not backdrop modals.

**Saved effects.** Saved step values/progress survive reload. Opening a draft does not submit it or create an intern profile.

**Source:** [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/admissions/form.tsx](../src/modules/admissions/form.tsx) · [src/modules/admissions/fields.tsx](../src/modules/admissions/fields.tsx)

## 7. Resume upload, quarantine, scan and retry

**Entry and forward path.** Select a PDF, request an upload grant, PUT bytes to private storage and request scanning. Upload and scan are separate stages from ordinary application field saves.

```mermaid
flowchart TD
A[Select allowed PDF] --> B[Upload grant and private PUT]
B --> C{Scan clean?}
C -->|No or unavailable| D[Submission blocked]
D -->|Retry scan| C
C -->|Yes| E[Clean resume for review]
B -->|Leave page| F[Stored object is not undone]
```

**Conditions and alternate paths.** PDF and 10 MB limits apply. Submission requires the latest clean resume. Failed/unavailable scan blocks progression. The mounted control retains document ID so Retry scan can retry the failed stage.

**Back, Cancel, backdrop and retry.** Choosing Cancel in the file picker uploads nothing. Leaving after upload does not undo stored bytes. Failed PUT requires upload recovery; failed scan uses Retry scan when offered. After reload read current document status.

**Saved effects.** Stored objects, metadata and scan state persist separately. A file selection or signed grant is not proof of clean upload.

**Source:** [src/modules/admissions/form.tsx](../src/modules/admissions/form.tsx) · [src/modules/files/scan.ts](../src/modules/files/scan.ts) · [src/modules/files/neon-storage.ts](../src/modules/files/neon-storage.ts)

## 8. Application submission and immutable revision

**Entry and forward path.** At review, applicant confirms consent and submits. Revalidate step 5, all required/versioned extra fields, course availability and latest clean resume; create a numbered immutable revision and set pending.

```mermaid
flowchart TD
A[Step 5 review] --> B{Consent, fields and clean resume valid?}
B -->|No| C[Return to fields or scan]
C --> A
B -->|Yes| D[Immutable revision and pending]
D --> E{Staff outcome}
E -->|Revision requested| C
E -->|Approve or reject| F[Saved final decision]
D -->|Back or repeated submit| G[Pending stays locked]
```

**Conditions and alternate paths.** Missing consent/data, unclean resume or non-editable state rejects submission. Replaying an already pending submit is a no-op. Approval/rejection/revision is a separate staff decision.

**Back, Cancel, backdrop and retry.** Review Back returns to saved editable steps before submission. Pending remains locked after Back/reload. A staff revision request explicitly reopens editing, then resubmission creates a new snapshot.

**Saved effects.** Snapshot, document reference, consent time, pending state, audit and notifications commit through the admissions transaction.

**Source:** [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/admissions/rules.ts](../src/modules/admissions/rules.ts)

## 9. Approval, rejection and requested revision loop

**Entry and forward path.** Admin reviews a pending immutable revision and chooses approve, reject or request revision, separating applicant-visible feedback from internal notes.

```mermaid
flowchart TD
A[Pending revision review] --> B{Decision}
B -->|Revision| C[Applicant edits and resubmits]
C --> A
B -->|Reject| D[Recorded rejection]
B -->|Approve| E{Batch, capacity and evidence valid?}
E -->|No| A
E -->|Yes| F[Profile and enrollment transaction]
A -->|Cancel before action| G[Keep pending]
```

**Conditions and alternate paths.** Approval rechecks active verified applicant, clean complete revision, eligible upcoming/active batch, timezone dates, curriculum, current mentor grant and capacity. It creates/reuses a profile and creates upcoming/active enrollment. Approved replay is harmless. Revision returns applicant to editing and resubmission; rejection is recorded.

**Back, Cancel, backdrop and retry.** Cancel/Back before deciding leaves pending. Failed eligibility returns to the decision form or batch configuration. Closing an approved/rejected record does not reverse it; read current status after uncertain responses.

**Saved effects.** Decision, profile/enrollment, linked inquiry status, audit and notifications persist through serialized admissions changes.

**Source:** [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/admissions/admin-ui.tsx](../src/modules/admissions/admin-ui.tsx)

## 10. Directory, enrollment acknowledgement and transfer

**Entry and forward path.** Directory opens profile and enrollment history; intern pages resolve their owner profile. Acknowledgement is distinct from reading the welcome page. Staff can make permitted ongoing-state changes or same-course batch transfers.

```mermaid
flowchart TD
A[Profile and enrollment history] --> B{Ongoing and permitted staff change?}
B -->|Closed or denied| C[Read-only]
B -->|Yes| D{Eligible same-course transfer?}
D -->|No| A
D -->|Yes| E[Save target batch and history]
E --> F[Reset acknowledgement]
F --> A
A -->|Back| G[Navigation only]
```

**Conditions and alternate paths.** States include upcoming, active, on_hold, extended, completed, discontinued and terminated. Transfer validates target batch eligibility/capacity/dates and resets acknowledgement. Closed enrollment is read-only for guarded work. Terminal outcomes use closure service.

**Back, Cancel, backdrop and retry.** Back among directory/profile/history is navigation only. A saved transfer is not undone by returning to the old batch. Re-acknowledge after transfer; a further correction requires a valid staff action.

**Saved effects.** Enrollment values, acknowledgement and historical state/date events persist without erasing prior evidence.

**Source:** [src/modules/admissions/service.ts](../src/modules/admissions/service.ts) · [src/modules/admissions/enrollment-ui.tsx](../src/modules/admissions/enrollment-ui.tsx) · [src/modules/admissions/intern-overview.tsx](../src/modules/admissions/intern-overview.tsx)

## 11. Curriculum authoring and version publication

**Entry and forward path.** Scoped staff save modules, lessons, release offsets and resources in a draft, then publish a curriculum version for course/batch use.

```mermaid
flowchart TD
N0["Curriculum draft"]
N1["Validate scope, lessons and resources"]
N2["Publish version"]
N3["Pin curriculum for learning"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Mentors require managed-batch scope. Published versions are pinned evidence. Private resources require allowed clean file scope; invalid resources or unavailable versions block use/publication.

**Back, Cancel, backdrop and retry.** Back keeps saved draft changes but loses unsent fields. Closing publication does not unpublish an existing version. Later edits use versioning rather than silently changing pinned evidence.

**Saved effects.** Structure, resources and publication/version references persist and feed learning release.

**Source:** [src/modules/daily/learning.ts](../src/modules/daily/learning.ts) · [src/modules/daily/curriculum-ui.tsx](../src/modules/daily/curriculum-ui.tsx) · [src/modules/daily/scope.ts](../src/modules/daily/scope.ts)

## 12. Lesson release, navigation and completion

**Entry and forward path.** Intern opens an owned enrollment and pinned curriculum. Release day/offset, enrollment dates and timezone determine which lessons/resources are available.

```mermaid
flowchart TD
N0["Own learning overview"]
N1["Check release and resource scope"]
N2["Read lesson and mark completion"]
N3["Persist progress and next lesson"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Ownership, participating state and release guards apply on access; guessing a URL does not unlock a lesson. Completion is an explicit saved operation, not merely opening a page.

**Back, Cancel, backdrop and retry.** Next/Previous lesson and Back to overview retain saved completion, not unsent local edits. Locked resource errors return to the overview or require waiting/correct scope.

**Saved effects.** Lesson completion becomes evidence for progress/performance; it does not itself approve enrollment completion.

**Source:** [src/modules/daily/learning.ts](../src/modules/daily/learning.ts) · [src/modules/daily/ui.tsx](../src/modules/daily/ui.tsx)

## 13. Assignment authoring and roster allocation

**Entry and forward path.** Staff create assignment drafts with deliverable type, opening/due times, late policy and attempt limit; publish and allocate to eligible individuals or batch roster.

```mermaid
flowchart TD
N0["Assignment draft"]
N1["Validate policy and eligible roster"]
N2["Publish and allocate"]
N3["Intern queue subject to work window"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Definition states are draft/published/archived. Allocation must match eligible batch enrollments. Publication does not bypass opening/closing/attempt/file guards.

**Back, Cancel, backdrop and retry.** Back retains only saved draft configuration. Closing allocation does not unassign. Reload allocations after an uncertain result before repeating writes.

**Saved effects.** Assignment and per-enrollment allocation persist and appear in the intern work queue.

**Source:** [src/modules/daily/assignments.ts](../src/modules/daily/assignments.ts) · [src/modules/daily/assignment-ui.tsx](../src/modules/daily/assignment-ui.tsx)

## 14. Assignment drafts, immutable attempts and review cycle

**Entry and forward path.** Allocated intern saves text/links/files and submits valid clean evidence. Staff review the latest immutable attempt and explicitly publish feedback/outcome.

```mermaid
flowchart TD
A[Allocated draft work] --> B{Deadline, attempts and clean files valid?}
B -->|No| A
B -->|Yes| C[Immutable submission]
C --> D[Staff draft review]
D --> E{Publish outcome}
E -->|Revision with available attempt and deadline| A
E -->|Accept| F[Final published feedback]
D -->|Back before publish| G[Review remains private]
```

**Conditions and alternate paths.** Allocation states include assigned/draft/submitted/under_review/revision/accepted. Submission checks effective deadline, late policy and attempt limit. Draft review/private notes stay hidden. Publication locks review; revision needs another available attempt and open or extended revision deadline.

**Back, Cancel, backdrop and retry.** Back keeps saved drafts only. Leaving review does not publish it. Revision returns to new work and a new immutable attempt, then latest-attempt review. Accepted work cannot be silently overwritten by reopening.

**Saved effects.** Drafts, immutable attempts, clean file links, published review, audit and notifications persist at their respective actions.

**Source:** [src/modules/daily/assignments.ts](../src/modules/daily/assignments.ts) · [src/modules/daily/assignment-ui.tsx](../src/modules/daily/assignment-ui.tsx) · [src/modules/daily/task-file.tsx](../src/modules/daily/task-file.tsx)

## 15. Project template library and creation

**Entry and forward path.** Staff version a project template/rubric and create a project for an eligible batch, member roster, reviewer and dates, pinning the chosen version.

```mermaid
flowchart TD
N0["Template library"]
N1["Validate project roster, reviewer and dates"]
N2["Create pinned draft or assigned project"]
N3["Publish member workspace"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Create starts draft or assigned. Member/batch/reviewer/date guards apply. Publishing an existing draft and archiving a completed project use checked state transitions; arbitrary jumps are rejected.

**Back, Cancel, backdrop and retry.** Back retains saved template versions/drafts; it does not publish. A newer template does not rewrite an existing pinned project.

**Saved effects.** Template versions, members, rubric/milestones and project publication/audit persist.

**Source:** [src/modules/projects/service.ts](../src/modules/projects/service.ts) · [src/modules/projects/library.tsx](../src/modules/projects/library.tsx)

## 16. Project activity, milestones, blockers and submission

**Entry and forward path.** Assigned members record updates/blockers and permitted milestone changes; staff respond/resolve blockers. Activity can move assigned to in_progress. Member submits clean evidence to create an immutable attempt.

```mermaid
flowchart TD
N0["Assigned member project"]
N1["Check work window and ownership"]
N2["Save updates, blockers and milestones"]
N3["Validate evidence and submit immutable attempt"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Scope, participating enrollment, project dates and milestone ownership apply. Submitted/completed/archived states restrict edits. Already submitted replay does not duplicate the attempt.

**Back, Cancel, backdrop and retry.** Back does not resolve posted blockers or submit work. Unsent edits may be lost; posted activity remains. Submitted work waits for reviewer; revision explicitly opens a new work cycle.

**Saved effects.** Activity, blocker resolution, milestone history, attempt snapshot and file links persist.

**Source:** [src/modules/projects/service.ts](../src/modules/projects/service.ts) · [src/modules/projects/workspace.tsx](../src/modules/projects/workspace.tsx)

## 17. Project evaluation, individual feedback and revision

**Entry and forward path.** Assigned reviewer opens the latest submitted attempt, scores pinned rubric and drafts individual feedback/private notes before publication.

```mermaid
flowchart TD
A[Latest submitted project attempt] --> B[Assigned reviewer draft]
B --> C{Publish validated outcome}
C -->|Revision deadline| D[Member work and new submission]
D --> A
C -->|Complete| E[Published individual feedback]
E --> F[Optional checked archive]
B -->|Back before publication| G[Draft notes remain private]
```

**Conditions and alternate paths.** Review checks reviewer, latest attempt ID, submitted state and score rules. Publication either sets revision_requested with valid deadline or completed with visible individual feedback. Completed projects can be archived.

**Back, Cancel, backdrop and retry.** Back from draft review does not reveal notes. Revision returns to member work and resubmission, then latest review. Closing published feedback does not reopen completion.

**Saved effects.** Review publication, individual feedback, state/deadline, audit and notifications persist; earlier attempts remain history.

**Source:** [src/modules/projects/service.ts](../src/modules/projects/service.ts) · [src/modules/projects/workspace.tsx](../src/modules/projects/workspace.tsx)

## 18. Attendance policy, check-in and checkout

**Entry and forward path.** Staff define working days/holidays, timezone times, verification and checkout policy. Intern checks in for an owned enrollment on a scheduled eligible date; grace distinguishes present/late and verification can produce pending.

```mermaid
flowchart TD
A[Own attendance today] --> B{Policy, dates and leave eligible?}
B -->|No| C[Unavailable or request correction]
B -->|Yes| D{Open and before cutoff?}
D -->|No| C
D -->|Yes| E[Present, late or pending check-in]
E --> F{Checkout enabled and before end?}
F -->|Yes| G[Save checkout once]
F -->|No or Back| H[Existing check-in remains]
```

**Conditions and alternate paths.** Require participating enrollment in dates, active/upcoming batch, configured policy, workday and no approved leave. Opening/cutoff guard check-in. Existing check-in is harmless repeat; another existing record needs correction. Checkout needs enabled policy, existing check-in and clock no later than end time.

**Back, Cancel, backdrop and retry.** Back/close does not undo timestamps or pause time. Missed cutoff leads to correction request. Retry reads the existing row rather than inventing a new check-in.

**Saved effects.** Unique daily attendance, reported status and timestamps persist; verification/marking is separate.

**Source:** [src/modules/daily/attendance.ts](../src/modules/daily/attendance.ts) · [src/modules/daily/ui.tsx](../src/modules/daily/ui.tsx)

## 19. Leave/correction requests, staff marking and absence job

**Entry and forward path.** Intern requests leave/correction with reason and enrollment-bounded dates. Staff approve/reject pending requests or mark a scoped roster/date with reason. Protected finalizer fills eligible missing attendance after cutoff.

```mermaid
flowchart TD
A[Leave or correction request] --> B{Valid dates and no duplicate?}
B -->|No| A
B -->|Yes| C[Pending review]
C --> D{Staff decision}
D -->|Reject| E[Resolution and notification]
D -->|Approve| F[Mark scheduled days with audit]
G[Protected finalizer] --> H[Fill eligible missing rows only]
C -->|Back| I[Pending stays pending]
```

**Conditions and alternate paths.** Corrections cover one current/past date; ranges are ordered and at most 30 days apart. Overlapping pending/approved same-kind requests block duplicates. Approval requires policy, marks scheduled days only, and protects approved leave from conflicting correction/marking. Finalization keeps existing records and advances a bounded date cursor.

**Back, Cancel, backdrop and retry.** Back before sending creates no request. Pending does not mean approved leave. A decided request is not reverted by reopening; refresh after competing reviewer changes. Job recovery reruns the protected job, not the whole business request.

**Saved effects.** Requests/decisions, attendance previous/next change log, reason, audit/notifications and finalization cursor persist.

**Source:** [src/modules/daily/attendance.ts](../src/modules/daily/attendance.ts) · [src/modules/daily/scope.ts](../src/modules/daily/scope.ts)

## 20. Assessment blueprint, publication and allocations

**Entry and forward path.** Staff configure questions, rubric, open/close time, duration and attempt limits; publish a pinned blueprint and allocate eligible enrollments.

```mermaid
flowchart TD
N0["Assessment draft"]
N1["Validate questions, timing and roster"]
N2["Publish pinned blueprint and allocate"]
N3["Intern assessment list"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Types include MCQ, descriptive, debugging, coding, practical and viva. Draft/published/archived states control access. Allocation does not bypass date/window or enrollment guards.

**Back, Cancel, backdrop and retry.** Back keeps saved configuration only. Closing allocation does not unpublish. Reload current state before retrying uncertain publication.

**Saved effects.** Definition, blueprint and allocations persist independently of attempts and grades.

**Source:** [src/modules/assessments/service.ts](../src/modules/assessments/service.ts) · [src/modules/assessments/staff.tsx](../src/modules/assessments/staff.tsx)

## 21. Timed attempt, autosave, stale tabs and confirmation

**Entry and forward path.** Start validates allocation/window/attempt allowance, resumes an existing live attempt and fixes deadline at min(close time, start plus duration). Expired attempts finalize before another is considered. Client autosaves after a one-second delay.

```mermaid
flowchart TD
A[Start or resume] --> B[Fixed server deadline]
B --> C[Versioned answers and autosave]
C -->|Stale version| D[Refresh current saved answers]
D --> C
C --> E{Submit or expiry?}
E -->|Keep editing before deadline| C
E -->|Confirm or expired| F[Finalize previously saved answers]
F --> G[Read-only attempt]
C -->|Back or reload| A
```

**Conditions and alternate paths.** answerVersion prevents stale-tab overwrites; validate question/choice/file scope. Late save finalizes previously saved answers and ignores late payload. Submit uses inline Confirm submission or Keep editing. Timeout disables edits and offers Refresh attempt status. Protected job also finalizes expiry.

**Back, Cancel, backdrop and retry.** Keep editing returns before deadline. Back/reload can lose unsaved answers and never pauses time; resume loads saved answers. Save error offers retry; stale version needs refresh. There is no universal before-unload guard or modal backdrop for confirmation.

**Saved effects.** Saved answer versions and final submission persist. A submitted/expired attempt is read-only after backward navigation.

**Source:** [src/modules/assessments/service.ts](../src/modules/assessments/service.ts) · [src/modules/assessments/attempt-form.tsx](../src/modules/assessments/attempt-form.tsx) · [src/modules/assessments/intern.tsx](../src/modules/assessments/intern.tsx)

## 22. Assessment marking and published results

**Entry and forward path.** Staff open submitted attempts, combine objective scoring with permitted manual scoring/feedback and publish results explicitly.

```mermaid
flowchart TD
N0["Submitted assessment attempt"]
N1["Validate scoring scope and bounds"]
N2["Save draft grade"]
N3["Publish intern-visible result"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Scope, question score bounds, terminal attempt and publication state are checked. Draft grades/private notes are not intern-visible. Published review cannot be edited like an unfinished draft.

**Back, Cancel, backdrop and retry.** Back does not publish marks. Invalid scores return to the form. Intern refresh before publication should not expose private review; reread a terminal result before attempting further changes.

**Saved effects.** Grade/publication evidence persists without changing submitted answer snapshots.

**Source:** [src/modules/assessments/service.ts](../src/modules/assessments/service.ts) · [src/modules/assessments/staff.tsx](../src/modules/assessments/staff.tsx)

## 23. Private work file upload and download lifecycle

**Entry and forward path.** Assignment/project/assessment files get a scoped upload grant, quarantined byte storage, format/size/scan verification and clean promotion before linking to work.

```mermaid
flowchart TD
N0["Scoped file selection"]
N1["Validate bytes, format, ownership and scan"]
N2["Promote clean and link evidence"]
N3["Authorized short-lived download"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** 10 MB, exact byte count and accepted PDF/ZIP/PNG/JPEG/Markdown signatures apply by purpose. File ownership/work/attempt and clean status are checked on submit and download. Failed scanner/mismatch blocks work submission.

**Back, Cancel, backdrop and retry.** Cancel picker uploads nothing. Back after upload does not delete objects. Retry the failed upload/scan stage and reread status. Authorized downloads use 60-second private URLs with attachment/octet-stream disposition.

**Saved effects.** Storage objects, quarantine/clean metadata and linked evidence persist separately. Expiring a download URL does not erase work.

**Source:** [src/modules/files/private-work.ts](../src/modules/files/private-work.ts) · [src/modules/files/scan.ts](../src/modules/files/scan.ts) · [src/modules/daily/task-file.tsx](../src/modules/daily/task-file.tsx)

## 24. Performance evidence, feedback and scorecards

**Entry and forward path.** Scoped staff aggregate learning, assignment, project, assessment and attendance evidence; draft feedback is explicitly published. Completion can create immutable scorecards.

```mermaid
flowchart TD
N0["Enrollment performance"]
N1["Calculate weighted evidence and blockers"]
N2["Resolve source work then draft feedback"]
N3["Publish feedback or snapshot at closure"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Weighted evidence and blockers determine readiness; arbitrary record counts do not. Intern sees only published feedback. Current evidence and historical scorecard snapshots serve different purposes.

**Back, Cancel, backdrop and retry.** Back from draft does not publish or resolve blockers. Follow blockers to original work/review, complete there and reload performance. Opening a scorecard does not recalculate its historical values.

**Saved effects.** Published feedback and scorecard snapshots persist; draft/private visibility remains controlled.

**Source:** [src/modules/closure/performance.ts](../src/modules/closure/performance.ts) · [src/modules/closure/reports.ts](../src/modules/closure/reports.ts)

## 25. Reflection, recommendation, closure and extension

**Entry and forward path.** Intern submits one reflection for an ongoing owned enrollment; current assigned mentor recommends complete/extend/hire/discontinue. Admin decides final closure.

```mermaid
flowchart TD
A[Ongoing enrollment] --> B[Reflection and current mentor recommendation]
B --> C{Admin decision valid?}
C -->|Evidence blockers| D[Resolve source work or recommendation]
D --> B
C -->|Valid extension| E[New permitted dates]
E --> A
C -->|Terminal decision| F[Closed enrollment and scorecard if required]
F --> G[Eligible document and hiring flows]
```

**Conditions and alternate paths.** Completion requires current mentor complete/hire recommendation and no performance blockers, then inserts scorecard. Extension must exceed old end, not precede today, and stay within batch end: extend batch first if necessary. Same terminal decision replay returns prior result; conflicting terminal change rejects.

**Back, Cancel, backdrop and retry.** Back before decision leaves ongoing. Recommendation alone is not completion. Blockers loop to source evidence/recommendation; valid extension returns to work under new dates. Back after closure does not reopen enrollment.

**Saved effects.** Reflection/recommendation, decision, enrollment event, scorecard, audit/notifications persist. Completion with hire recommendation can create hiring follow-up.

**Source:** [src/modules/closure/service.ts](../src/modules/closure/service.ts) · [src/modules/closure/ui.tsx](../src/modules/closure/ui.tsx)

## 26. Hiring follow-up and batch archive

**Entry and forward path.** After eligible completion, staff track hiring through recommended/interviewing/offered/hired/declined. Batch archive is a separate administrative operation.

```mermaid
flowchart TD
N0["Completed enrollment or archive request"]
N1["Check completion and unresolved batch records"]
N2["Save hiring outcome or checked archive"]
N3["Historical closed records remain"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Hiring requires completed enrollment. Archive rejects unresolved enrollments and requires batch end passed unless batch completed. Repeated archive is harmless.

**Back, Cancel, backdrop and retry.** Back loses unsent hiring changes only. Archive errors lead to unresolved enrollment closure or corrected batch dates; dismissing does not resolve them. Saved archive remains effective.

**Saved effects.** Hiring state and archive audit persist independently from the enrollment closure decision.

**Source:** [src/modules/closure/service.ts](../src/modules/closure/service.ts) · [src/modules/closure/ui.tsx](../src/modules/closure/ui.tsx)

## 27. Document templates, issue, revoke and replacement

**Entry and forward path.** Admin selects a versioned template/eligible enrollment, generates and stores a PDF, then issues its snapshot. Kinds: offer, joining, performance, completion, recommendation and certificate.

```mermaid
flowchart TD
A[Template and eligible enrollment] --> B{Active issuance already exists?}
B -->|Yes| C[Return current issued record]
B -->|No| D[Generate PDF, store object and issue snapshot]
D --> C
C --> E{Authorized and not revoked?}
E -->|Yes| F[Private expiring download]
E -->|No| G[Deny download]
C --> H[Explicit revoke]
H -->|Checked replacement| D
```

**Conditions and alternate paths.** Kind-specific eligibility applies. Existing active issuance returns prior record. Replacement requires revoked prior document not already replaced. Revocation is idempotent. Owner/admin download rechecks active status and authorization before a 60-second URL.

**Back, Cancel, backdrop and retry.** Cancel before issue creates no issuance. Object storage and DB issue are separate steps, not a guaranteed atomic external rollback. Back after issue/revoke does not undo it; checked replacement is the correction path.

**Saved effects.** Template/snapshot, object reference, issuance/revocation/replacement, audit/notifications persist. Downloaded copies cannot be recalled by closing the page.

**Source:** [src/modules/closure/documents.ts](../src/modules/closure/documents.ts) · [src/modules/closure/ui.tsx](../src/modules/closure/ui.tsx)

## 28. Announcements, preferences, notifications and email

**Entry and forward path.** Admin targets company/course/batch; mentors only assigned batches. Save draft, schedule, or publish now. Users read their notifications and set announcement/reminder preferences.

```mermaid
flowchart TD
A[Scoped announcement editor] --> B{Draft, scheduled or immediate?}
B -->|Draft| C[Saved unpublished]
B -->|Scheduled| D[Protected publication job]
B -->|Immediate| E[Resolve eligible recipient preferences]
D --> E
E --> F[Notifications and deduplicated outbox]
F --> G{Delivery succeeds?}
G -->|No| H[Record failed attempt and retry]
H --> G
G -->|Yes| I[Record delivery]
```

**Conditions and alternate paths.** Publication resolves active verified eligible recipients/preferences and deduplicates recipient/outbox creation. Scheduled publication and release/deadline reminders need protected jobs. Email delivery can fail after a business action commits and uses persisted retry state.

**Back, Cancel, backdrop and retry.** Back from draft does not publish. Closing a published notice cannot retract delivered messages. Archive is explicit. Retry delivery through outbox processing, not by repeating an approved application or review.

**Saved effects.** Announcements, recipients, notifications/read state, preferences and delivery attempts persist; queued email is not delivery proof.

**Source:** [src/modules/closure/communications.ts](../src/modules/closure/communications.ts) · [src/modules/closure/announcement-ui.tsx](../src/modules/closure/announcement-ui.tsx) · [src/modules/notifications/outbox.ts](../src/modules/notifications/outbox.ts) · [src/modules/notifications/delivery.ts](../src/modules/notifications/delivery.ts)

## 29. Management views, reports and export dismissal

**Entry and forward path.** Management reads granted aggregate views; admin/mentor reports retain scope. Table selection/filtering feeds native export dialog: PDF, CSV, XLSX or HTML; visible/selected/filtered/all scopes.

```mermaid
flowchart TD
A[Scoped report filters] --> B[Open export dialog]
B --> C{Scope count and row limit valid?}
C -->|No| D[Refresh report and correct selection]
D --> B
C -->|Yes| E[Busy export blocks dismissal]
E --> F[Download, close and refresh]
B -->|Idle Cancel, Escape or backdrop| A
E -->|Failure| B
```

**Conditions and alternate paths.** Server export posts source endpoint query/IDs/format; client export uses loaded rows. Expected row count and maximum export limit are checked; mismatch errors need refresh. A reporting grant does not confer operating grants.

**Back, Cancel, backdrop and retry.** Idle Cancel/X/Escape/backdrop closes export. Busy blocks all those dismiss paths. Error stays recoverable; success downloads, closes and refreshes. Table Back/filters change the view, not source business data.

**Saved effects.** Downloaded reports do not mutate enrollment or evidence. Shared export implementation is src/components/export-dialog.tsx.

**Source:** [src/modules/workspace-reports.ts](../src/modules/workspace-reports.ts) · [src/modules/closure/reports.ts](../src/modules/closure/reports.ts) · [src/modules/closure/report-ui.tsx](../src/modules/closure/report-ui.tsx)

## 30. Protected jobs, audit and operational recovery

**Entry and forward path.** Operator scheduler invokes protected attendance, assessment, communications and email job routes. A dashboard render or Next.js deployment alone is not a scheduler.

```mermaid
flowchart TD
N0["Authorized scheduler call"]
N1["Validate credentials and dependencies"]
N2["Run bounded eligible work"]
N3["Commit cursor, final state and audit"]
N0 --> N1
N1 --> N2
N2 --> N3
N1 -->|Invalid or unavailable| R["Correct fields, scope or dependency"]
R --> N0
N0 -->|Back or Cancel before action| X["Return without submitting"]
N3 -->|Back or refresh| Y["Saved state remains; reload current record"]
```

**Conditions and alternate paths.** Credentials/configuration precede bounded work. Assessment expiry and attendance cursor processing preserve prior rows; communication/outbox deduplication controls repeats. Missing scanner/storage/email dependencies require operational recovery.

**Back, Cancel, backdrop and retry.** No backdrop/Back exists for jobs. Inspect current result/audit and rerun the correct protected job after repair. Do not replay a complete business action just to repair email.

**Saved effects.** Finalized rows, cursors, audit and delivery attempts survive navigation. Existing staging/preflight edits remain outside this addition.

**Source:** [src/modules/daily/attendance.ts](../src/modules/daily/attendance.ts) · [src/modules/assessments/service.ts](../src/modules/assessments/service.ts) · [src/modules/closure/communications.ts](../src/modules/closure/communications.ts) · [src/modules/notifications/delivery.ts](../src/modules/notifications/delivery.ts)

## Review scope and reproducibility

The module flows describe source behaviour, including existing uncommitted code. This documentation addition does not change application code. Application tests, live storage/scanner/email services, payment providers and deployed jobs were not exercised for this addition. Earlier documents and their exports are preserved as historical review records; their test counts are not new evidence. The generated validation record covers this guide, diagram rendering, local links, HTML overflow and PDF text bounds. Visual PDF review is recorded there separately.

See [architecture](01-system-architecture.md), [system flow](02-system-flow.md), [features](03-modules-and-features.md), [roles](04-roles-and-ownership.md) and [export instructions](tools/README.md). Current source-linked conditions here take precedence over an older narrative where working-tree behaviour has changed.
