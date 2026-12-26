import "server-only";
import { createDatabase, createPool } from "./runtime";
import { databaseUrl } from "@/lib/env";

const runtime = globalThis as typeof globalThis & {
  gradmyPool?: ReturnType<typeof createPool>;
};
let db: ReturnType<typeof createDatabase> | undefined;

export function getDb() {
  runtime.gradmyPool ??= createPool(databaseUrl("DATABASE_URL"));
  db ??= createDatabase(runtime.gradmyPool);
  return db;
}
