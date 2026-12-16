# Gradly release verification

Phase 6 has development evidence for the core F01–F24 workflows. Hosted staging, workload validation and UAT remain release gates. The application and its Neon development migrations are available for stakeholder testing locally.

## Feature traceability

| Feature | Development evidence | Hosted or remaining verification |
| --- | --- | --- |
| F01 Authentication | Account integration and Chromium sign-in, protected redirects, verification/reset, suspension and session revocation | Staging HTTPS and inbox receipt |
| F02 Roles and settings | Staff invitation/rules and admin/mentor/management boundaries | Confirm workspace roles and organization settings |
| F03 Courses and batches | Course and batch setup, published curriculum and seat validation | Confirm operational cohort schedule |
| F04 Inquiries | Intake, conversion and scoped pipeline | Validate production fields and volume |
| F05 Registration | Application draft, clean PDF and submission through Chromium | Verify staged storage origin and scanner |
| F06 Approval | Correction, approval, seat race and duplicate handling | Stakeholder approval walkthrough |
| F07 Intern directory | Permanent profile and scoped directory/export | Review role visibility and export policy |
| F08 Enrollment | Enrollment, transfer, onboarding and history | Confirm cohort operations |
| F09 Curriculum authoring | Immutable published version, release offsets and scanned resources | Review sample curriculum versions |
| F10 Learning | Locked-resource denial and completion persistence after reload | Validate user navigation on hosted mobile |
| F11 Assignment allocation | Published allocation limited to the intended intern or batch | Confirm reviewer permissions |
| F12 Assignment review | Scanned files, expiry, immutable attempts and publish visibility | Confirm file limits in staging |
| F13 Project library | Independent projects reuse pinned template versions | Review reusable templates |
| F14 Project workspace | Membership isolation, milestone state and blocker resolution | Test with intended team sizes |
| F15 Project review | Signed ZIP, scoped reviewer, revision history and individual feedback | Confirm hosted ZIP scanning |
| F16 Attendance | Local time cutoffs, duplicate check-in, leave, corrections and replay | Enable and observe cutoff scheduler |
| F17 Assessments | Autosave, fixed deadline, scoring, scoped PDF and published grades | Enable and observe expiry scheduler |
| F18 Performance | Weighted evidence, private feedback, publication and immutable snapshots | Approve course-specific weights |
| F19 Communications | Scoped announcements, scanned attachments, lesson release and deadline reminders, preferences and replay | Schedule delivery and verify staged Reloop inbox receipt |
| F20 Documents | Real generated PDF, download scope, revocation and replacement | Validate approved letter language and privacy choices |
| F21 Completion | Eligibility, extension, approved completion, hiring outcomes and same-profile re-enrollment | Stakeholder UAT |
| F22 Management | Cohort totals, scoped metrics and read-only role | Review dashboard definitions and filters with stakeholders |
| F23 Reporting | Preview/export reconciliation, formula escaping and export auditing | Validate expected export sizes and formats |
| F24 Security and maintenance | Local role denial and upload checks, dependency audit, job authorization, readiness probe, quarantine inspection and isolated restore | Hosted hardening, monitoring and load validation |

## Security and recovery evidence

- Better Auth rate limits remain active. Browser scenarios clear only the rate-limit records in disposable databases to avoid shared loopback test interference.
- Private downloads use short-lived signed URLs. Browser test tooling redacts signed URLs in transport errors. Issued PDF rendering uses embedded fonts and denies filesystem and network resources.
- CSV exports neutralize spreadsheet formula prefixes. Excel export uses the patched write-excel-file release. The dependency audit reported zero vulnerabilities after updating Vitest and the legacy Drizzle build-tool dependency.
- The Postgres 18.7 backup rehearsal restored and reconciled checksums for 68 tables and 147 synthetic rows in a different disposable database. Hosted Neon point-in-time and private-object recovery still need the staging exercise.
- The Neon development buckets were reachable and the quarantine dry-run deleted zero objects. Record the approved retention policy before scheduling cleanup.

## Local performance baseline

A restored PostgreSQL fixture was expanded to 500 synthetic enrollments. Across 20 warm reads per query, the 25-row enrollment preview took 13.2 ms at p95 and the management KPI query took 20.8 ms at p95. A representative filtered cohort SQL plan executed in 0.999 ms. These are loopback measurements. Hosted timings at the approved workload remain a release gate.

## Hosted release gate

The workspace has no linked Gradly hosting project or confirmed staging service configuration. The local environment uses development Neon, a local app origin, and a loopback scanner. The release needs a hosted staging origin, a separate scoped staging database/storage configuration, reachable hosted ClamAV, an approved Reloop test inbox and scheduler setup. Production promotion also requires stakeholder UAT, workload measurements at approved volume, explicit release authorization, and provider recovery evidence.

[Release runbook](release-runbook.md)
