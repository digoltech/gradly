import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

const minimumConnections = 4;

export function createPool(connectionString: string) {
  const url = new URL(connectionString);
  // Neon's proxy supports immediate TLS on PostgreSQL TCP connections.
  // Leave other PostgreSQL servers and explicit negotiation settings unchanged.
  if (
    url.hostname.endsWith(".neon.tech") &&
    !url.searchParams.has("sslnegotiation")
  ) {
    url.searchParams.set("sslnegotiation", "direct");
  }
  const pool = new Pool({
    connectionString: url.toString(),
    max: 12,
    min: minimumConnections,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 60_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    pipeline: true,
  });
  pool.on("error", () =>
    console.error("A Gradmy database connection was interrupted."),
  );
  return pool;
}

export async function warmPool(pool: Pool) {
  await Promise.all(
    Array.from({ length: minimumConnections }, async () => {
      const client = await pool.connect();
      try {
        await client.query("select 1");
      } finally {
        client.release();
      }
    }),
  );
}

export function createDatabase(pool: Pool) {
  return drizzle(pool, { schema });
}

export function connectDatabase(connectionString: string) {
  const pool = createPool(connectionString);
  return { pool, db: createDatabase(pool) };
}

export type GradmyDb = ReturnType<typeof connectDatabase>["db"];
export type GradmyTransaction = Parameters<
  Parameters<GradmyDb["transaction"]>[0]
>[0];
