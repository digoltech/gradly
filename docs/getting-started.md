# Set up Gradly

1. Install Git, Node.js 24 (includes npm). Check versions in a new terminal. Use a short path such as C:/dev on Windows. Use PowerShell, Git Bash or a POSIX shell.
2. Clone your fork using the [workflow](development-workflow.md). Run the installation commands below from the root. Keep the committed lockfiles. Install dev dependencies so the root prepare script can set up Husky.

```sh
npm ci
```

3. Copy `.env.example` to `.env.local` using your editor without overwriting existing values. Run `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"` separately for each local signing secret. Never paste results into issues.
4. Point DATABASE_URL and DATABASE_MIGRATION_URL at the same sandbox Postgres database with separate application and migration roles. Reserve gradly_test for TEST_DATABASE_URL. Set APP_URL and BETTER_AUTH_URL to http://localhost:3000 and generate independent BETTER_AUTH_SECRET and CRON_SECRET values. Run npm run db:migrate on the development database. Follow the root README for initial accounts and sandbox mail. The public shell works before integrations are connected.
5. Run `npm run dev` and open the URL printed by the client. Check the sign-in page and confirm network requests go to your sandbox. Use synthetic accounts only.
6. Run `npm run check:push`. Verify `git config --get core.hooksPath` shows .husky/_. See [troubleshooting](troubleshooting.md) before reporting an error.
