import "server-only";
import { connectDatabase } from "./runtime";
import { databaseUrl } from "@/lib/env";

const runtime = globalThis as typeof globalThis & {
  gradlyDatabase?: ReturnType<typeof connectDatabase>;
};

export function getDb() {
  runtime.gradlyDatabase ??= connectDatabase(databaseUrl("DATABASE_URL"));
  return runtime.gradlyDatabase.db;
}
