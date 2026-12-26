import { expect, test } from "@playwright/test";
import { testDatabaseUrl } from "../test-database";

test("F01 public account entry and protected workspace redirects", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Learn. Build.Evolve.",
  );
  await page.getByRole("link", { name: "Sign in", exact: true }).click();
  await page.getByRole("link", { name: "Create an account" }).click();
  await expect(
    page.getByRole("heading", { name: "Create an account" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter your full name.")).toBeVisible();

  await page.getByRole("link", { name: "Sign in", exact: true }).last().click();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  for (const path of [
    "/admin/staff",
    "/mentor",
    "/management",
    "/intern",
    "/application/status",
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
  }
});

test("F24 small viewport, dark theme, and unauthenticated job denial", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await page
    .getByRole("button", { name: "Toggle light or dark theme" })
    .click();
  await expect(page.locator("html")).toHaveClass(/dark|light/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    360,
  );
  for (const job of ["email", "attendance", "assessments", "communications"]) {
    expect((await request.post("/api/jobs/" + job)).status()).toBe(401);
  }
  if (testDatabaseUrl()) {
    const readiness = await request.get("/api/health");
    expect(readiness.ok()).toBe(true);
    expect(await readiness.json()).toEqual({ status: "ready" });
    expect(readiness.headers()["cache-control"]).toContain("no-store");
  }
  for (const width of [768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/login");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBe(width);
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("link", { name: "Skip to content" }),
    ).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#main-content$/);
  }
});
