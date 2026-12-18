import { execSync } from "node:child_process";
const lint = ["npm run lint"];
const verify = [
  "npm run check:push",
  "npm run test:integration",
  "npm run build",
  "npm run test:e2e",
];
for (const command of process.argv.includes("--lint")
  ? lint
  : [...lint, ...verify]) {
  console.log(command);
  try {
    execSync(command, { stdio: "inherit" });
  } catch {
    process.exitCode = 1;
  }
}
