# Verification

- Before pushing run `npm run check:push` for Next type generation, TypeScript and Vitest unit tests.
- Run `npm run verify` for lint and the project checks below. Check every failed command, including earlier failures if later checks passed.
- On a PR, CI checks changed application sources with ESLint and Prettier. To reproduce after fetching upstream, run `node scripts/check-files.mjs --diff <full-upstream-main-sha>` using the output of `git rev-parse upstream/main`.
- Use Node 24 and an empty disposable PostgreSQL 17 gradly_test database. Export TEST_DATABASE_URL in the shell. Run npx playwright install chromium --only-shell before verify. The suite includes lint, typecheck, unit and integration tests, Next build and Chromium E2E. Never target the app database.

## Evidence for review

Reproduce the defect before changing code. Add a deterministic test with isolated fixtures. Check allowed, invalid and denied cases. Include commands and actual results in the PR. Report unavailable services separately from failures. Do not suppress warnings, lower assertions or regenerate unrelated snapshots.
