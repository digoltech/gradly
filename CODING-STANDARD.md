# Engineering standards for Gradly

Next.js App Router pages in src/app use server actions and route handlers. Keep authenticated changes server-side, check session, account status, permission, record scope and workflow state, then use Drizzle transactions against PostgreSQL. Keep audit records append-only. Treat uploads, exports, scheduled jobs and invitation links as independent authorization boundaries.

## Implementation

- Use descriptive camelCase variables and functions, PascalCase React components and types, and UPPER_SNAKE_CASE environment keys. Match neighboring module filenames and existing persisted names.
- Keep parsing, permissions, business logic and persistence distinct. Reuse an existing module before adding another abstraction. Keep the established import and module conventions.
- Use strict TypeScript, narrow unknown input with runtime validation and avoid any. Document justified exceptions and test the boundary.
- Use ESLint and Prettier from the relevant package. Run its local Prettier with --write only on your files, then inspect the diff. Avoid mass formatting.
- Explain non-obvious constraints with a short comment. Remove debug output. Keep generated files out of source unless the project tracks them deliberately.

## User interface

Use functional components, stable keys, unconditional hooks and effect cleanup. Derive state when possible. Handle loading, empty, failed and retry states. Prevent duplicate submission. Provide meaningful labels, focus order, contrast and accessible error feedback.
Test narrow widths and keyboard-only use. Prefer semantic HTML and visible focus. Check existing components before introducing a new pattern.

## Trust and data

Authenticate on the server, validate every untrusted field, authorize the role and the specific record, and return only permitted fields. Never rely on hidden buttons. Preserve API status and payload contracts. Use bounded pagination with deterministic ordering. Do not leak stack traces, credentials or personal records.

Review query plans before adding indexes. Apply schema changes to disposable databases first. Describe compatibility, backfill and rollback. Use a transaction for changes that must succeed together. Keep credentials server-side and avoid sending private data to analytics.

## Review evidence

A fix needs a regression test. New behavior needs success, denial and invalid-input cases. Document changed commands, API responses, configuration and migration order in the same PR. Include measurements for performance claims.
