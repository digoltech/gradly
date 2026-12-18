# Gradly | Roles and ownership

## How workspace access is decided


```mermaid
flowchart TD
User[Session] --> V{Active and verified?}
V -->|No| L[Login or verification]
V -->|Yes| G{Staff grants?}
G -->|Yes| S[Resolve granted workspace]
S --> A[Admin]
S --> M[Mentor]
S --> R[Management]
G -->|No| P{Intern profile?}
P -->|Yes| I[Intern]
P -->|No| C[Applicant]
```


Staff grants are independent. The default landing order is admin, mentor, management. An admin assignment alone does not grant a mentor workspace. Intern access derives from the profile and enrolment. See src/app/workspace/page.tsx and src/modules/auth/roles.ts.

## Responsibilities and handoffs

| Actor | Frontend journey | Server ownership boundary |
|---|---|---|
| Visitor | Browse courses → inquiry or registration | Public catalogue and intake only. Protected pages require identity. |
| Applicant | Verify email → draft → submit → correct or view decision | applicationOwned checks the applicant. A submission cannot approve itself. |
| Intern | Onboard → attendance and learning → projects and exams → documents | ownedEnrollment joins the current user to the profile. Project membership and publication rules further restrict access. |
| Mentor | Open assigned batch → allocate work → review → recommend completion | canManageBatch limits work to the assigned scope. Recommendation passes to admin for the decision. |
| Admin | Configure staff and batches → admit → supervise → decide → issue | Staff management, organization settings and audit permissions require admin. Administrative services recheck authorization. |
| Management | Open dashboard → filter cohort → inspect trends → export | Report and aggregate reads. No operational approval authority comes with this role. |

## Permission matrix

| Area | Applicant | Intern | Mentor | Admin | Management |
|---|---|---|---|---|---|
| Account | Own | Own | Own | Own and staff administration | Own |
| Admissions | Own draft | Own profile | Assigned learners | Decide and enrol | Reporting |
| Attendance | — | Log and request | Review assigned | Manage | Metrics |
| Curriculum and assignments | — | Learn and submit | Author and review within scope | Manage | Metrics |
| Projects and exams | — | Participate | Allocate and grade | Manage | Reporting |
| Performance | — | Published results | Feedback | Manage | Metrics |
| Completion | — | Reflect and view | Recommend | Decide and issue | Reporting |
| Notifications | Own when addressed | Own | Own and scoped announcements | Manage announcements | Own |
| Reports | — | Personal views | Assigned | Organization | Read and export |
| Staff, settings and audit | — | — | — | Manage | — |

## Enforcement checks

Inspect src/modules/auth/server.ts for the session and verification gates, daily/scope.ts for enrolment checks and the relevant service for record checks. A hidden link cannot enforce ownership.

The accounts suite passed invitation, suspension and role boundaries. Daily and evaluation suites passed locked lesson, team isolation and restricted publication scenarios. Chromium staff check — Passed · mentor denied admin. Management exports and recipient-only downloads still need the storage-enabled browser journey. Test cross-batch access using two separate mentor accounts before sign-off.
