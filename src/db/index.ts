import "server-only";
import { createDatabase, createPool, warmPool } from "./runtime";
import { databaseUrl } from "@/lib/env";

const runtime = globalThis as typeof globalThis & {
  gradmyPool?: ReturnType<typeof createPool>;
};
let db: ReturnType<typeof createDatabase> | undefined;

function getPool() {
  runtime.gradmyPool ??= createPool(databaseUrl("DATABASE_URL"));
  return runtime.gradmyPool;
}

export async function warmDatabase() {
  await warmPool(getPool());
}

export function getDb() {
  db ??= createDatabase(getPool());
  return db;
}
