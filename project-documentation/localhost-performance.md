# Localhost performance results

## Latest immediate-save investigation — native TCP batching

**The immediate-save target remains unmet on the current localhost-to-Neon connection path.** Application transaction overhead is lower, but the latest bare-driver test spent 1,688 ms establishing a TCP connection before its first query. No billing, suspension, region or database schema setting was changed.

| Latest production-build localhost test                             | Samples |      Measured duration |
| ------------------------------------------------------------------ | ------: | ---------------------: |
| Warm concurrent committed saves                                    |      24 |             252–378 ms |
| First committed saves after server startup and editor loads        |       4 |             912–931 ms |
| Immediate committed saves after six minutes idle                   |       4 |         1,970–2,002 ms |
| Bare native TCP connection after a separate six-minute idle period |       1 |    1,688 ms to connect |
| SELECT 1 after that connection                                     |       1 | 101 ms; 1,789 ms total |

Warm saves had a median of 325 ms and nearest-rank p95 of 377 ms. The cold browser run used no typing or intentional lead time and recorded zero preparation responses. All four saves were committed before confirmation and their final fields were verified directly in Neon. The session span took 1,715–1,754 ms and the mutation span took 162–214 ms. These small cold samples do not establish a provider latency distribution or a guaranteed lower bound for every future request; they demonstrate why the current path cannot be claimed to meet the requested budget.

The separate native-driver probe made no portal authentication or business mutation calls. After six minutes without benchmark queries it created a native pg Client using direct TLS and the current pooled Neon URL, then issued SELECT 1. That isolates connection establishment from the portal's session and mutation services. The application pool also logged four idle connection interruptions in the browser run. Those logs do not by themselves prove which Neon suspension or connection-timeout setting caused the interruption.

### Additional code changes

- Native PostgreSQL TCP pipelining is enabled in the existing pool. Its maximum and retained floor remain twelve and four connections.
- A dedicated guarded-commit helper checks out one client. It first sends BEGIN READ COMMITTED and the ordered shared guards together, and waits for both to succeed. Only then does it send the parameterized, permission-gated write/audit statement and COMMIT back-to-back on that same client.
- The helper waits for both results and requires a COMMIT command tag before returning the saved ID. A failed statement aborts the transaction; its queued COMMIT returns ROLLBACK. A missing commit response returns an unconfirmed-save error asking the user to refresh before retrying. There are no automatic write retries. Failed rollback cleanup discards the client.
- SQL values remain bound parameters. The transaction-opening batch contains only the existing static guards; no form values are interpolated into it. Authorization still executes in a fresh statement snapshot after any guard wait.
- This path is used for existing course updates and attendance schedule upserts, whose complete permission/write/audit decision is in one SQL statement. Operations requiring client-side branching retain the existing sequential transaction path.
- Save-button hover and focus no longer launch a duplicate preparation lookup. Focus on an actual input, input activity and returning to a visible tab retain the earlier bounded optional preparation behavior. The immediate-save test above recorded zero preparation responses.

The fresh production build, typecheck and focused lint passed. All 27 unit tests passed. Unit coverage includes waiting for commit, opening/guard failure without a business write, write failure with queued rollback, lost commit confirmation, rejection of a ROLLBACK tag, bound input values and discarding a broken client. Live checks verified exact values containing quotes and backslashes, denial of a mentor course write, audit-failure rollback on the new path, and pool usability afterward. The live guard-wait test changed only a disposable batch assignment under the exclusive guards; the waiting save then rejected the former mentor using its fresh permission snapshot. Existing array, time-zone and policy-boundary checks also passed. The new integration regression for pipelined audit rollback is present, but the full isolated suite remains blocked by missing TEST_DATABASE_URL.

All four disposable courses and batches, their attendance policies and their target audit entries were removed. A follow-up query verified zero remaining records in each group. The benchmark browser requested sign-out for its two test sessions and closed its contexts.

Restart the local Node server to apply the pool configuration; HMR cannot change options on clients already created in the shared global pool. The measurements above used a fresh production server on port 3139 with supported Node.js 22.24.0, independently of other running servers.

The next investigation is an application server close to the unchanged AWS Singapore Neon endpoint. An existing hosting target has not been identified from the repository, no hosting service has been provisioned, and the user's decision about allowing the Node server to run in Singapore is pending. Colocation can reduce network setup time but must be measured before promising a sub-1.5-second cold submit. Unattended keep-awake polling has not been added.

[Native node-postgres pipelining](https://node-postgres.com/features/pipelining) · [PostgreSQL protocol flow](https://www.postgresql.org/docs/current/protocol-flow.html) · [Neon connection latency](https://neon.com/docs/connect/connection-latency)

## Earlier TCP-only results — 27 December 2026

Course updates and mentor attendance schedule saves now meet the 1.5-second submit target in the tested return-to-edit flow. **The strict target for an immediate Save after idle remains unmet.** Preparation overlaps a real edit; it does not remove database wake-up time or acknowledge an uncommitted write.

| Final production-build localhost scenario                      | Saves | Submit to committed confirmation |
| -------------------------------------------------------------- | ----: | -------------------------------: |
| Four concurrent warm saves, six rounds                         |    24 |                       415–570 ms |
| First four saves after server startup and loading the editors  |     4 |                   1,045–1,049 ms |
| Save immediately after six minutes idle, without editing first |     4 |                   1,682–1,695 ms |
| Six minutes idle, then 2,284 ms of editing before Save         |     4 |                       576–580 ms |

The warm median was 439 ms and the nearest-rank p95 was 550 ms. Four-save idle samples do not establish a production latency guarantee. Both idle intervals were uninterrupted by benchmark database queries, and the browser check rejects an interval if a preparation response appears during its quiet wait. Other users and workloads on the database or computer were outside the benchmark's control.

In the immediate-save case, the session span took 1,212–1,262 ms and the mutation span took 312–324 ms, with browser and request overhead on top. In the resumed-edit case, the preparation response arrived in 1,220–1,257 ms while the user was typing. The subsequent Save took 576–580 ms. Including the measured editing interval, first edit to confirmation took about 2.86 seconds. These measurements distinguish a fast submit from the whole return-to-work interaction.

### Implementation

- The database uses native `pg` over PostgreSQL TCP with TLS. The configured application URL remains pooled. Neon connections use `sslnegotiation=direct` unless the connection string explicitly selects another mode. This skips the SSLRequest exchange while retaining TLS and the configured endpoint. Fresh-connection probes measured 374–386 ms with direct TLS and 485–537 ms with the standard negotiation, before their first query.
- The save endpoint reads the Better Auth session and account once. It leaves current permission checks inside the transaction, removing the duplicate role-grant read. Cross-request role and account status caches have not been enabled.
- Successful course updates and attendance policy saves check permission, write the record and insert its audit entry in one statement after acquiring the existing shared guards. The guards retain their staff-then-admissions ordering and the permission statement gets a fresh READ COMMITTED snapshot. Create-course and other workflow behavior retains its existing checks. Attendance upserts preserve the initial effective date and finalization boundary. IANA and numeric-offset time zones retain the existing local-day behavior.
- Course and schedule forms make a bounded preparation request on form focus, input, pointer entry, or return to a visible tab after inactivity. Requests are deduplicated across those forms in a tab and throttled to one attempt per four minutes. There is no periodic polling. Hidden tabs skip preparation. A preparation failure does not block the ordinary Save, which authenticates and authorizes again.
- `/api/workspace/prepare` verifies the origin and a current verified account, returns no identity data, and makes no business-record changes. It returns 204 only after its session lookup succeeds. Preparation never displays a save-success message. Only the committed save response can do that.
- Successful save responses expose `Server-Timing` spans for session lookup and mutation, without SQL text, parameters or identity information. Refreshed page data continues to load in the background after confirmation.

The configured application and migration database addresses both identify **AWS Singapore, `ap-southeast-1`**. No database region, Neon billing, suspension setting or schema was changed. The preparation request wakes the existing connection on user activity; unattended idle behavior remains governed by the current Neon settings.

### Verification and limits

Tests ran with supported Node.js 22.24.0 and a local production build on port 3139 against the current Neon data. Four browser contexts used two existing accounts, saving two disposable courses and two disposable mentor schedules concurrently. The timer ran from the form submit event to the first animation frame showing committed success. Final values were checked directly in Neon. The final browser run requested sign-out for its two test sessions and closed its browser contexts.

The production build and typecheck passed. All 21 unit tests passed, and focused lint passed without warnings. Live disposable-record checks passed for course persistence, mentor denial of admin writes, assigned-batch scope, atomic rollback on audit failure, shared/exclusive guard compatibility, holiday/day arrays, and initial/finalized policy dates across Asia/Kolkata, America/Los_Angeles, UTC, +05:30 and -0530. The final browser run also verified that the save API denies a mentor's course operation. Anonymous and cross-origin preparation calls were rejected.

Regression integration cases cover revoked, suspended and unverified admin updates and attendance date preservation. The full isolated integration suite remains blocked by missing TEST_DATABASE_URL; these added cases have been typechecked but are not claimed as executed. The live checks used only disposable workflow records. All four courses, four batches, their attendance policies and their test-target audit entries were removed, and a follow-up query verified zero remaining records in each group.

The strict immediate-click target still needs further work. This report does not claim that every first submit after idle is below 1.5 seconds. Development-mode compilation, network variance and heavier workflows can also exceed that budget. The observations above are production-build localhost samples for the two specified save workflows.

[Neon TCP/TLS and idle connection latency](https://neon.com/docs/connect/connection-latency) · [Neon regions](https://neon.com/docs/introduction/regions) · [PostgreSQL Read Committed snapshots](https://www.postgresql.org/docs/current/transaction-iso.html#XACT-READ-COMMITTED)

## Earlier concurrent and idle submit measurements

These samples preceded the TCP/TLS and activity preparation changes above.

The application changes meet the 1.5-second target for the measured warm concurrent course and schedule saves. The longer idle target remains unmet under the retained Neon billing and suspension settings.

| Scenario                                                              | Saves | Click to durable confirmation |
| --------------------------------------------------------------------- | ----: | ----------------------------: |
| Four simultaneous warm saves, six rounds                              |    24 |                  645–1,329 ms |
| Four simultaneous saves after 75 seconds idle                         |     4 |                  893–1,168 ms |
| First four saves after server startup with the lightweight auth build |     4 |                1,325–1,525 ms |
| Subsequent simultaneous saves with that final build                   |     8 |                    691–940 ms |
| Four simultaneous saves after an uninterrupted six-minute idle period |     4 |                2,572–2,594 ms |

The 24-save warm run had a median of 889 ms and p95 of 1,304 ms. The longer idle run is a four-save check, not a reliable tail-latency estimate. The six-minute run occurred before the final auth bundle trim. That import change was retested for startup and warm requests, without claiming that it removes database resume latency.

The test used four separate browser contexts sharing two existing test accounts, with two concurrent admin course saves and two concurrent mentor schedule saves. Each request changed a separate disposable record. Success was measured from the submit event to the first animation frame showing the committed save confirmation.

The first attempt at the final six-minute measurement was interrupted by an early verification query. Its approximately one-second results are excluded. The replacement run above sent no benchmark queries during its six-minute wait. Other workloads on the computer and database were outside the benchmark's control. Earlier measurements included concurrent builds and tests for another project.

Course and schedule forms now receive a JSON confirmation once their transaction and audit entry commit. Their refreshed page data loads afterward in the background. This measures a durable save response, not completion of every background page read. Existing server-action entry points remain available, and both entry points share their form validation and domain mutation services.

Independent course and schedule writes now share the staff and admissions guards. Role changes and admissions workflows retain exclusive guards, while conflicting updates to the same record still use PostgreSQL row locking. The database pool opens four connections during server initialization and retains a floor of four, within its existing maximum of twelve. Warmup releases clients on both success and query failure. It performs no periodic keep-awake queries.

The auth configuration uses Better Auth's documented minimal build for custom adapters. The Drizzle adapter, active-account checks and current role reads remain in the request path. This avoids loading the unused Kysely integration.

The final production build and typecheck passed. Sixteen unit tests passed, and focused lint checks passed. The full isolated integration suite remains blocked by missing TEST_DATABASE_URL. Live checks against the disposable records verified persisted field values and demonstrated that independent saves can share the guard while exclusive staff and admissions locks are denied during the transaction.

All four disposable courses, four batches, schedules and their test audit entries were removed after verification. No migration or paid hosting change was made. The user chose to retain the current Neon billing and suspension settings. The report therefore does not claim a strict sub-1.5-second guarantee for startup, database resume, network delays or heavier concurrent workloads.

[Pool retention semantics](https://node-postgres.com/apis/pool) · [Server initialization](https://nextjs.org/docs/app/api-reference/file-conventions/instrumentation) · [Better Auth minimal build](https://better-auth.com/docs/guides/optimizing-for-performance#bundle-size-optimization) · [Neon cold starts](https://neon.com/docs/connect/connection-latency)

The development portal continues to use the current Neon database. The changes improve repeat navigation and profile saves with the existing Next.js, Better Auth, Drizzle and PostgreSQL stack. They require no database migration.

## Browser measurements

Both versions ran on the same Windows computer against the same Neon data with a seeded intern account. The baseline used the portal source from before the performance edits. The production builds also ran locally. These measurements describe this machine and sample, not a deployed service.

| Mode and interaction                                 | Before median | After median | Before p95 | After p95 |
| ---------------------------------------------------- | ------------: | -----------: | ---------: | --------: |
| Development, overview and attendance navigation      |        894 ms |       711 ms |   1,133 ms |    791 ms |
| Development, save an existing profile                |      1,442 ms |       785 ms |   1,768 ms |  1,049 ms |
| Production build, overview and attendance navigation |        635 ms |       521 ms |     684 ms |    949 ms |
| Production build, save an existing profile           |      1,444 ms |       904 ms |   1,529 ms |    960 ms |

Navigation measurements used real sidebar clicks, the browser clock, and the next frame after the destination content appeared. The destination marker was the priorities section or the attendance requests heading. Each run alternated the two routes 24 times. The table excludes the first visit in each direction and uses the nearest-rank 95th percentile for the remaining 22 clicks. The first attendance visit in the development comparison took 4.39 s before and 1.50 s after. Compilation and existing build caches make first-visit results variable.

Each save run submitted the seeded profile 20 times with its existing values and waited for the confirmation. Development timings used a browser observer. Production timings used the same Playwright confirmation wait before and after and include its polling time. Compare figures within each mode. A separate functional check changed a demo field, verified it from an authorized mentor view, restored the field and checked it again.

The proposed development targets were one second for a warm navigation and 1.5 seconds for a simple save at p95. Both sampled interactions met those targets. The production navigation median improved, while its p95 increased. Several overview renders approached 950 ms even though the final server response on typical warm overview requests took around 330 ms. Browser rendering, streaming and scheduling remain worth profiling if that tail matters in deployment.

## What changed

- Protected requests can load the session and user together through Better Auth’s Drizzle joins. The portal still checks active status and fetches current role grants. The database pool is shared across development reloads.
- The overview reads an owned enrollment with its profile in one request. A dedicated SQL query returns the required lesson counts and next released, incomplete lesson. Attendance and course details can render independently. Attendance requests skip queries used only by the attendance dashboard.
- The intern profile screen reads the profile directly. A profile edit checks the active, verified account and updates its owned record in one SQL statement. The account row stays locked through that update. The affected intern, mentor and admin detail routes are revalidated.
- Shared forms navigate once after a successful save to another URL. Same-URL saves requiring a refresh still refresh. Editing an unpublished lesson or curriculum draft revalidates the curriculum pages.
- Staff attendance fetches 15 roster rows per page. Sorting, search and filtering run in SQL. Selection survives sorting and page navigation within the same batch and date. Exports use the same batch authorization and fetch selected, filtered or all rows independently of the current page.
- Admin intern details reuse batch options for repeated courses within the same request.

## Where time still goes

- A fresh Neon connection took 1.34 s in one probe. Five trivial queries on the same connection took 69–74 ms each. A warmed production build served the landing page in 9–13 ms and the database health check in 85–96 ms. These measurements include network time.
- The admin applications count, page and two dropdown queries ran in parallel. Each took 1.39–1.42 s with a fresh pool and 83–113 ms on repeat. The seeded admin login was unavailable. Those figures measure the real data queries, not an authenticated admin page load.
- The tested mentor roster had three rows. Scoped exports, filtering, selection after sorting and access from another mentor were checked against Neon. Larger roster sizes and multi-page behavior should also be exercised with representative staging data.
- Development compiles pages on demand. For latency acceptance checks, run a current production build against the same Neon data, separately from the dev server. For a deployed service, repeat the workflow from the users’ location and compare application and database regions if network time dominates.

[Next.js local development](https://nextjs.org/docs/app/guides/local-development) · [Better Auth Drizzle joins](https://better-auth.com/docs/adapters/drizzle#joins)

## Admin and mentor follow-up

The broader production-build sweep visited 48 admin destinations and 28 mentor destinations against current Neon data. Each destination received three full page visits. It covered index pages, new-record forms and one reachable example of each detail route. Dynamic route examples do not cover every record or lifecycle state.

The admin overview failed because its recent-applications SQL joined a table named user instead of users. The admin intern detail failed when an older enrollment event lacked previousState and newState. Both failures have code fixes. The timeline now shows Enrollment updated for an event without those fields.

Independent dashboard reads now run together on the admin and mentor overviews. Report filter options run alongside report counts and rows. Performance lists load batch and course options together. Assessment and assignment details load their batch choices and record together while retaining the batch access check. Published assignments skip the draft allocation checklist. Mentor batch access uses a single authorized query covering both admin and assigned mentor grants.

Successful same-URL saves no longer trigger a second client refresh after the action revalidates the page. Course saves invalidate the course editor, catalog and admin overview. They previously invalidated the entire admin workspace.

The first broad development sweep ran during compilation and other browser checks. Its timings include machine contention and should not be used to calculate a before-and-after speedup. The separate production sweep completed all mentor destinations without a page error and exposed the admin history failure described above. Most warmed index and detail reads were between 0.6 and 1.1 seconds. The initial production overview samples also included connection startup. These are page-load measurements, not per-route p95 estimates.

The submit checks used an existing demo course and the seeded mentor's existing attendance schedule. They saved current field values. The operations add normal audit entries. Application decisions, staff invitations, grades, announcements and document issuance were not submitted because those actions affect people or publish records. Their forms were inspected through the route sweep. Testing these writes end to end needs designated disposable workflow records.

The earlier deleted test helper prevented the build and has been replaced within the Playwright configuration with an isolated test-database check. The current unit suite also covers roster export access and selection. The report does not establish production readiness or performance under concurrent user load.

Final verification of the follow-up changes passed both repaired admin routes in a fresh production build. Five course saves took 1,994, 2,700, 1,862, 1,862 and 1,829 ms. Five mentor schedule saves took 2,124, 2,047, 1,595, 1,579 and 2,140 ms. The test reloaded each editor and confirmed that the original course title and full attendance schedule form values matched. The remaining save times exceed the earlier proposed 1.5-second target. These workflows still include authorization, transaction serialization, persistence, audit and a page update across the remote database connection. The current fixes do not establish that all submit latency is resolved.

## Submit latency with disposable records

The latest changes reduce database trips while preserving the transaction and audit requirements. Staff and admissions advisory locks are acquired in their existing order in one database request. Permission checks execute afterward in a separate statement with a fresh READ COMMITTED snapshot. Course writes, attendance-policy upserts and assignment draft writes now save their audit entry within the same SQL statement. The statement returns the saved identifier only after the audit insert succeeds.

Assignment actions redirect directly to the saved editor after a successful transaction, avoiding the previous action response followed by a separate client navigation. The redirect runs outside the error handler so it reaches Next.js correctly.

A local production build against the current Neon database was tested with a disposable draft course, an empty disposable batch assigned to the seeded mentor, assignment drafts and announcement drafts. Course titles and attendance offsets changed on every sample. Database reads verified the final values before cleanup.

| Browser workflow                                 | Samples |   Median |      p95 |  Slowest |
| ------------------------------------------------ | ------: | -------: | -------: | -------: |
| Course save                                      |      22 | 1,076 ms | 1,364 ms | 1,381 ms |
| Attendance schedule save, isolated run           |      22 | 1,104 ms | 1,396 ms | 1,440 ms |
| Announcement draft creation                      |       3 | 1,224 ms | 1,280 ms | 1,280 ms |
| Assignment draft creation and saved editor ready |       4 | 1,176 ms | 1,254 ms | 1,254 ms |

Course, attendance and announcement times use the browser submit event through the next animation frame after success confirmation. Assignment times include the destination editor becoming usable. These are warm local production-build samples. The small draft-creation samples are smoke checks, not reliable estimates of tail latency.

The first attendance run overlapped an assignment browser test and recorded two slower confirmations at 1,618 and 1,947 ms. A subsequent isolated attendance run recorded the 22 samples above. The 1.5-second result therefore applies to the measured isolated workflow, not every possible network or concurrent workload. Cold connections and development compilation still add time.

Live disposable-record checks verified that an audit insert failure rolled back its course update, a mentor could not edit a course, and an unassigned mentor could not change another batch's schedule. Draft assignment persistence also passed. An automated audit rollback regression was added to the integration suite.

The production build and typecheck passed. The nine unit tests passed. Lint reports one pre-existing unused import warning in the demo seed. The full isolated integration suite could not run because TEST_DATABASE_URL is absent. The live checks above used only the newly created disposable records on current Neon data.

All disposable courses, batch, schedule, assignment drafts, announcement drafts and their test audit entries were removed after verifying persistence. Cleanup also removed the orphan disposable course from an initial failed fixture setup. No migration was required.
