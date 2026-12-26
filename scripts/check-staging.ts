import { loadEnvConfig } from "@next/env";
import { runPreflight } from "./staging-preflight";

async function main() {
  // Use Next's production-mode precedence. Exported staging settings take priority.
  // Suppress loader diagnostics, which can contain environment file contents.
  loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const passed = await runPreflight(({ name, status, detail }) =>
    console.log(`[${status}] ${name}: ${detail}`),
  );
  console.log(
    "Preflight is not release approval. Confirm isolation, bucket privacy, scanner definitions, delivery, schedules, recovery and UAT using the runbook.",
  );
  process.exitCode = passed ? 0 : 1;
}

main().catch(() => {
  console.error(
    "[fail] Staging preflight: unable to complete; check staging configuration and rerun.",
  );
  process.exitCode = 1;
});
