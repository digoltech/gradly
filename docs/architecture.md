# How a request moves through Gradly

Next.js App Router pages in src/app use server actions and route handlers. Keep authenticated changes server-side, check session, account status, permission, record scope and workflow state, then use Drizzle transactions against PostgreSQL. Keep audit records append-only. Treat uploads, exports, scheduled jobs and invitation links as independent authorization boundaries.

## Trace your first change

Start with a visible user action. Find its handler, follow the call to the server, and record the input schema, allowed role, record filter and persistence operation. Locate a nearby test. Check both the successful response and what an unauthorized user sees.

Map the issue to project_features.md and check docs/implementation-status.md for completed slices. Keep schema and reviewed migrations in sync.

Document any changed API with request, response, error status, sample synthetic data and compatibility notes. For a database change include migration order, backup assumptions and rollback strategy.
