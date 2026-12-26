import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectDatabase } from "../../src/db/runtime";
import { account, rateLimit, roleGrant, user } from "../../src/db/schema";
import { expectNoAxeViolations } from "../axe";
import { testDatabaseUrl } from "../test-database";

/*
 * Visual baselines for the Gradly redesign. Run with `npm run test:visual`; refresh with `-- --update-snapshots`
 * only after reviewing the diff. Baselines are per platform (Playwright adds the OS to each file name).
 */
const viewports = [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
] as const;
const themes = ["light", "dark"] as const;
const stylePath = path.join(__dirname, "screenshot.css");

async function prepare(
  page: Page,
  theme: (typeof themes)[number],
  width: number,
  height: number,
) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
  await page.addInitScript(
    (value) => window.localStorage.setItem("theme", value),
    theme,
  );
}

for (const theme of themes)
  for (const viewport of viewports) {
    test(`UI kit · ${theme} · ${viewport.name}`, async ({ page }) => {
      await prepare(page, theme, viewport.width, viewport.height);
      await page.goto("/dev/ui");
      await expect(
        page.getByRole("heading", { name: "Form sections" }),
      ).toBeVisible();
      await expect(page).toHaveScreenshot(
        `ui-kit-${theme}-${viewport.name}.png`,
        {
          fullPage: true,
          animations: "disabled",
          stylePath,
          maxDiffPixelRatio: 0.01,
        },
      );
    });
  }

test("UI kit has no WCAG violations", async ({ page }) => {
  await page.goto("/dev/ui");
  await expectNoAxeViolations(page);
});

// Staff roles come from role grants. Intern screens are captured inside the e2e flows, which build real enrollments.
const roles = ["admin", "mentor", "management"] as const;

test.describe("role overviews", () => {
  const url = testDatabaseUrl();
  const password = "Gradly visual fixture password";
  const emails = Object.fromEntries(
    roles.map((role) => [role, `visual-${role}-${randomUUID()}@example.test`]),
  ) as Record<(typeof roles)[number], string>;

  test.beforeAll(async () => {
    if (!url) return;
    const connection = connectDatabase(url);
    try {
      await migrate(connection.db, { migrationsFolder: "drizzle" });
      await connection.db.delete(rateLimit);
      const hash = await hashPassword(password);
      await connection.db.transaction(async (tx) => {
        for (const role of roles) {
          const id = randomUUID();
          await tx.insert(user).values({
            id,
            email: emails[role],
            name: `Visual ${role[0].toUpperCase()}${role.slice(1)}`,
            emailVerified: true,
          });
          await tx.insert(account).values({
            id: randomUUID(),
            userId: id,
            providerId: "credential",
            accountId: id,
            password: hash,
          });
          await tx.insert(roleGrant).values({ userId: id, role });
        }
      });
    } finally {
      await connection.pool.end();
    }
  });

  for (const role of roles)
    for (const theme of themes)
      for (const viewport of viewports) {
        test(`${role} overview · ${theme} · ${viewport.name}`, async ({
          page,
        }) => {
          test.skip(
            !url,
            "Provide an isolated test PostgreSQL database for role screenshots.",
          );
          await prepare(page, theme, viewport.width, viewport.height);
          await page.goto("/login");
          await page.getByLabel("Email address").fill(emails[role]);
          await page.getByLabel("Password", { exact: true }).fill(password);
          await page
            .getByRole("button", { name: "Sign in", exact: true })
            .click();
          await expect(page).toHaveURL(new RegExp(`/${role}$`));
          // Greeting and dates change per run; mask them so only layout and styling are compared.
          const mask = [
            page.locator("header h1"),
            page.locator("[data-dynamic]"),
            page.locator("time"),
          ];
          await expect(page).toHaveScreenshot(
            `${role}-overview-${theme}-${viewport.name}.png`,
            {
              fullPage: true,
              animations: "disabled",
              mask,
              stylePath,
              maxDiffPixelRatio: 0.01,
            },
          );
          if (theme === "light" && viewport.name === "desktop")
            await expectNoAxeViolations(page);
        });
      }
});
