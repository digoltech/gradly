# Localhost performance results

The development portal continues to use the current Neon database. The changes improve repeat navigation and profile saves with the existing Next.js, Better Auth, Drizzle and PostgreSQL stack. They require no database migration.

## Browser measurements

Both versions ran on the same Windows computer against the same Neon data with a seeded intern account. The baseline used the portal source from before the performance edits. The production builds also ran locally. These measurements describe this machine and sample, not a deployed service.

| Mode and interaction | Before median | After median | Before p95 | After p95 |
| --- | ---: | ---: | ---: | ---: |
| Development, overview and attendance navigation | 894 ms | 711 ms | 1,133 ms | 791 ms |
| Development, save an existing profile | 1,442 ms | 785 ms | 1,768 ms | 1,049 ms |
| Production build, overview and attendance navigation | 635 ms | 521 ms | 684 ms | 949 ms |
| Production build, save an existing profile | 1,444 ms | 904 ms | 1,529 ms | 960 ms |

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
