import { expect, type Page } from "@playwright/test";

// Playwright compiles specs as CommonJS in this repo, so `require.resolve` is available.
const axePath = require.resolve("axe-core/axe.min.js");
type AxeResult = {
  violations: {
    id: string;
    impact: string | null;
    help: string;
    nodes: { target: unknown[] }[];
  }[];
};

/**
 * Runs axe-core against the current page for WCAG 2.2 A/AA rules and fails with a readable list.
 * Optional `include` narrows the scan (e.g. an open dialog) when the rest of the page was scanned already.
 */
export async function expectNoAxeViolations(page: Page, include?: string) {
  await page.addScriptTag({ path: axePath });
  const result = (await page.evaluate(async (scope) => {
    const axe = (
      window as unknown as {
        axe: { run: (context: unknown, options: unknown) => Promise<unknown> };
      }
    ).axe;
    return axe.run(scope ? { include: [scope] } : document, {
      runOnly: {
        type: "tag",
        values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
      },
      resultTypes: ["violations"],
    });
  }, include ?? null)) as AxeResult;
  const report = result.violations.map(
    (v) =>
      `${v.impact ?? "?"} ${v.id}: ${v.help} → ${v.nodes
        .slice(0, 3)
        .map((n) => n.target.join(" "))
        .join(", ")}`,
  );
  expect(
    report,
    `axe found ${report.length} WCAG violation(s) on ${page.url()}`,
  ).toEqual([]);
}
