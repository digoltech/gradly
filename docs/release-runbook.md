# Gradly release runbook

## Release status

Phase 5 is verified in development. Phase 6 validates the candidate locally and on an isolated test database. A hosted staging project, scoped staging credentials, hosted ClamAV connectivity, and stakeholder UAT are required for the hosted release gate.

## Staging environment

- Use a separate hostname and a separate Neon branch or project for staging. Stage with fictional records. Configure a restricted runtime database role and a separate migration owner. Use environment-specific Better Auth and job secrets.
- Set APP_URL and BETTER_AUTH_URL to the same HTTPS origin. Configure Reloop with the confirmed sender and a staging inbox approved for delivery verification.
- Keep both Neon buckets private. Configure signed PUT for the exact staging origin. Test the CORS preflight and both buckets with `npm run storage:check`. Repeat on the production origin before promotion.
- Run ClamAV with current definitions on a trusted network reachable from the app runtime. The development loopback scanner is only for local testing.
- Set CRON_SECRET in the scheduler and web service. A protected scheduler is required in every environment expected to run timed operations. [Vercel cron behavior and plan limits](https://vercel.com/i/event-driven-architecture)
- Record the prior application release, candidate commit, database branch, migration history and restore point before migration. Neon branches can inherit storage objects. Use a clean staging branch or explicitly review copied bucket contents. [Neon Object Storage branching](https://neon.com/blog/building-neon-object-storage?a=43afc77f-ee9f-4693-80a3-ca38f55553e9)

## Verification and promotion

1. Verify a clean install with `npm ci`, then run lint, type checks, unit tests, PostgreSQL integration and the production build. Give browser tests a disposable database named `gradly_test` or `gradly_test_<suffix>`.
2. Run Playwright with `GRADLY_VERIFY_STORAGE=1` against an isolated database and the intended test buckets. Set `GRADLY_E2E_PORT` only if the default loopback port is occupied. Exercise the signed admission resume, lesson resource, assignment, project, assessment, college document, announcement attachment and certificate paths.
3. Rehearse the database migration and restore on an isolated destination. Record the schema versions, sample row checks, duration and restoration scope. Test recovery of a private object as a separate provider step.
4. In hosted staging, apply migrations with the owner connection, deploy the verified candidate to the staging target, then call the minimal readiness endpoint at `/api/health`. A ready response covers database connectivity. Verify scanner, storage, email and scheduler separately.
5. With approved test identities, check the applicant-to-intern flow, mentor review, management report reconciliation, certificates, role denial, email receipt and scheduled job activity. Record stakeholder acceptance, expected volumes, and release authorization before promotion.

## Jobs and retention

| Route | Proposed cadence | Expected evidence |
| --- | --- | --- |
| `/api/jobs/email` | Every minute | A staged message leaves the queue and the approved inbox receives it |
| `/api/jobs/attendance` | Every five minutes | Missing eligible workdays finalize in their batch timezone and reruns add no duplicate |
| `/api/jobs/assessments` | Every minute | An expired attempt submits saved answers without an open browser |
| `/api/jobs/communications` | Every five minutes | Timed announcements release and lesson or deadline reminders stay deduplicated |

Send `Authorization: Bearer <CRON_SECRET>` to each scheduled job. Monitor readiness, scheduler lag, email failures and scanner reachability. Configure the schedule through the selected host or an authenticated external scheduler.

Use `npm run storage:cleanup` to preview quarantine cleanup. It reports counts only. After the branch, age policy and preview are reviewed, the explicit `--apply` flag removes eligible objects in recognized quarantine prefixes that are more than seven days old. Review database and clean-document retention separately. Certificate revocation blocks subsequent signed-link creation. Links already issued expire within 60 seconds.

## Recovery

- If smoke tests fail, pause schedulers, identify the affected services, and switch the app back to the recorded working release. The migrations for Phases 3–5 are additive. Check compatibility before serving old code against a newly migrated database.
- If data repair is needed, restore to an isolated branch or database before changing the active connection. Check enrollment, submission, scorecard, issuance and notification counts, test a restricted runtime login, and verify private object access from the recovered environment. A database dump does not restore bucket objects.
- Resume schedulers after verifying they use the intended environment. Check replay and ensure email and deadline reminders remain idempotent.

## Evidence to record before production

- Hosted staging build and service checks, plan limits, TLS and exact origins.
- Current restore window and isolated provider recovery evidence for the database and private objects.
- Stakeholder UAT, agreed workload and performance evidence, production environment ownership, and release authorization.
