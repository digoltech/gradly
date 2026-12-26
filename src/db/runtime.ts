import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function createPool(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 12,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 60_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
  pool.on("error", () => console.error("A Gradmy database connection was interrupted."));
  return pool;
}

export function createDatabase(pool: Pool) {
  return drizzle(pool, { schema });
}

export function connectDatabase(connectionString: string) {
  const pool = createPool(connectionString);
  return { pool, db: createDatabase(pool) };
}

export type GradmyDb = ReturnType<typeof connectDatabase>["db"];
export type GradmyTransaction = Parameters<Parameters<GradmyDb["transaction"]>[0]>[0];
