import { defineConfig, devices } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

function testDatabaseUrl() {
  const local = existsSync(".env.local") ? parseEnv(readFileSync(".env.local", "utf8")) : {};
  const url = process.env.TEST_DATABASE_URL || local.TEST_DATABASE_URL;
  if (!url) return undefined;
  if (!/^\/gradmy_test(?:_[a-z0-9]+)?$/.test(new URL(url).pathname)) {
    throw new Error("Playwright requires an isolated gradmy_test database.");
  }
  return url;
}

const port = Number(process.env.GRADMY_E2E_PORT ?? "3130");
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Choose a valid GRADMY_E2E_PORT.");
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests/e2e",
  reporter: "list",
  workers: 1, // Browser scenarios share one isolated database.
  use: { ...devices["Desktop Chrome"], baseURL },
  webServer: {
    command: `node ./node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    timeout: 30_000,
    reuseExistingServer: false,
    env: {
      APP_URL: baseURL,
      BETTER_AUTH_URL: baseURL,
      DATABASE_URL: testDatabaseUrl() ?? "",
      RELOOP_API_KEY: "",
      EMAIL_FROM: "",
      BETTER_AUTH_SECRET: "gradmy-isolated-playwright-key-only",
      CRON_SECRET: "gradmy-isolated-playwright-jobs-only",
    },
  },
});
