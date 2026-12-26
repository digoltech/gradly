import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./tests/test-database";

const port = Number(process.env.GRADLY_E2E_PORT ?? "3130");
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Choose a valid GRADLY_E2E_PORT.");
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  reporter: "list",
  workers: 1, // Browser scenarios share one isolated database.
  use: { ...devices["Desktop Chrome"], baseURL },
  projects: [
    { name: "e2e", testDir: "./tests/e2e" },
    // Screenshot baselines are OS-specific, so they run on demand (npm run test:visual), not in the default suite.
    { name: "visual", testDir: "./tests/visual" },
  ],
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
      BETTER_AUTH_SECRET: "gradly-isolated-playwright-key-only",
      CRON_SECRET: "gradly-isolated-playwright-jobs-only",
      GRADMY_UI_KIT: "1", // Serves the synthetic /dev/ui kit for visual and accessibility checks.
    },
  },
});
