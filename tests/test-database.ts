import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function testDatabaseUrl() {
  const local = existsSync(".env.local")
    ? parseEnv(readFileSync(".env.local", "utf8"))
    : {};
  const value = process.env.TEST_DATABASE_URL || local.TEST_DATABASE_URL;
  if (!value) return undefined;
  try {
    if (/^\/gradly_test(?:_[a-z0-9]+)?$/.test(new URL(value).pathname))
      return value;
  } catch {
    // The test runner reports the same safe error for invalid URLs and database names.
  }
  throw new Error(
    "Set TEST_DATABASE_URL to an isolated database named gradly_test or gradly_test_<suffix>.",
  );
}
