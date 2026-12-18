# Gradly | System flow

## From first visit to alumni


```mermaid
flowchart TD
A[Browse open courses] --> B{Ready to apply?}
B -->|No| C[Send inquiry]
C --> D[Staff follow up]
D --> E[Register and verify]
B -->|Yes| E
E --> F[Save application and upload evidence]
F --> G{Admin review}
G -->|Correction| F
G -->|Reject| H[Show decision]
G -->|Approve| I[Create profile and enrol]
I --> J[Onboarding and daily work]
J --> K[Projects and assessments]
K --> L[Feedback and eligibility]
L --> M{Completion decision}
M -->|Extend| J
M -->|Complete| N[Issue documents and record outcome]
N --> O[Alumni or new enrolment]
```


## 1. Discover and apply

A visitor opens /programs and selects /programs/[slug]. The catalogue filters by publication status and opening and closing dates. A visitor can submit /inquiry for follow-up or start at /apply. Registration creates the account. Email verification unlocks protected pages. An unauthenticated request redirects to /login.

Applicants save form steps at /application. The service verifies ownership before changing the draft. The applicant supplies the required evidence and submits a revision. /application/status shows the decision. A correction returns the record for editing and resubmission. Rejection ends that review without opening the intern workspace.

## 2. Admit and assign


```mermaid
sequenceDiagram
participant P as Applicant
participant S as Gradly
participant A as Admin
participant DB as PostgreSQL
P->>S: Submit completed revision
S->>DB: Check owner and persist submission
A->>S: Review and choose batch
S->>DB: Serialize admission and recheck capacity
alt Seat available
DB-->>S: Persist profile and enrolment
S-->>P: Show onboarding
else Conflict
S-->>A: Resolve duplicate or capacity conflict
end
```


The administrator prepares the course, batch, dates and mentor. The approved intern completes onboarding and checks the current enrolment. Transfers preserve event history. The server resolves /workspace from staff grants first, then the intern profile, otherwise application status.

## 3. Learn and submit work

1. The intern checks in. The attendance policy evaluates the batch-local day and records raw time. A correction or leave request goes to staff for a decision.
2. Published lessons unlock according to release rules. The intern opens a resource and records completion. A direct request for locked content must also fail.
3. Staff allocate assignments to a batch or individual. The intern uploads work, waits for scan acceptance and submits an attempt. Reviewers return it for revision or publish feedback. Earlier attempts remain available.
4. A team follows a project template, updates milestones and resolves blockers. Members submit a version for review. The reviewer records individual feedback.
5. The assessment fixes the question set and deadline. Saved answers support recovery. Objective answers are scored automatically and staff grade written responses before publication.

## 4. Close the enrolment

The mentor reviews evidence and records feedback and a recommendation. The intern can submit a reflection. The administrator checks eligibility and records an extension or completion decision. Extensions return the intern to active work. Completion preserves the performance snapshot. Staff issue documents and record hiring outcomes separately. Revoked documents must no longer be treated as current.

## 5. Reporting and exit

Management reads scoped totals and exports filtered results. Interns access their own published outcomes and documents. A returning intern retains the same profile with a new enrolment. Signing out ends the session. Suspension revokes access even if a prior workspace URL is reused.
