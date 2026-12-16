import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export function connectDatabase(connectionString: string) {
  const pool = new Pool({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 10_000,
  });
  pool.on("error", () => console.error("A Gradly database connection was interrupted."));
  return { pool, db: drizzle(pool, { schema }) };
}

export type GradlyDb = ReturnType<typeof connectDatabase>["db"];
export type GradlyTransaction = Parameters<Parameters<GradlyDb["transaction"]>[0]>[0];
