import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { connectDatabase } from "../../src/db/runtime";
import { account, rateLimit, roleGrant, user } from "../../src/db/schema";
import { testDatabaseUrl } from "../test-database";

test("F01 a mentor signs in directly and stays outside admin routes", async ({
  page,
}) => {
  const url = testDatabaseUrl();
  test.skip(
    !url,
    "Provide an isolated test PostgreSQL database for the staff browser flow.",
  );
  if (!url) return;

  const email = `browser-mentor-${randomUUID()}@example.test`;
  const password = "Gradly browser fixture password";
  const id = randomUUID();
  const connection = connectDatabase(url);
  try {
    await migrate(connection.db, { migrationsFolder: "drizzle" });
    await connection.db.delete(rateLimit);
    await connection.db.transaction(async (tx) => {
      await tx
        .insert(user)
        .values({ id, email, name: "Browser Mentor", emailVerified: true });
      await tx.insert(account).values({
        id: randomUUID(),
        userId: id,
        providerId: "credential",
        accountId: id,
        password: await hashPassword(password),
      });
      await tx.insert(roleGrant).values({ userId: id, role: "mentor" });
    });
  } finally {
    await connection.pool.end();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/login");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: /^Hello, / })).toBeVisible();
  await expect(page).toHaveTitle(/Mentor workspace/);
  await page
    .getByText("Open workspace navigation", { exact: true })
    .locator("..")
    .click();
  await expect(
    page
      .getByRole("navigation", { name: "Workspace navigation" })
      .getByRole("link", { name: "Mentor overview" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff & access" })).toHaveCount(
    0,
  );
  await page.goto("/admin/staff");
  await expect(page).toHaveURL(/\/access-denied$/);
});
