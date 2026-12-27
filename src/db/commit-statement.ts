import { sql, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { Pool } from "pg";

const dialect = new PgDialect();

export class CommitUnconfirmedError extends Error {
  constructor(cause?: unknown) {
    super("The database commit could not be confirmed.", { cause });
    this.name = "CommitUnconfirmedError";
  }
}

/** Only for one atomic, permission-gated write with no client-side branching. */
export async function commitGuardedStatement(
  pool: Pool,
  guard: SQL,
  statement: SQL,
) {
  const opening = dialect.sqlToQuery(
    sql`begin isolation level read committed; ${guard}`,
  );
  if (opening.params.length)
    throw new Error("Transaction guards must not contain parameters.");
  const write = dialect.sqlToQuery(statement);
  const client = await pool.connect();
  let discard = false;
  try {
    // Do not send a write until BEGIN and all guards have succeeded. The write
    // then gets its own fresh READ COMMITTED snapshot after any lock wait.
    await client.query(opening.sql);
    // Each command keeps its protocol error boundary. A failed write aborts the
    // transaction, so PostgreSQL answers COMMIT with ROLLBACK. No write is retried.
    const [saved, committed] = await Promise.allSettled([
      client.query<{ id: string }>({ text: write.sql, values: write.params }),
      client.query("commit"),
    ]);
    if (committed.status === "rejected")
      throw new CommitUnconfirmedError(committed.reason);
    if (committed.value.command !== "COMMIT") {
      if (saved.status === "rejected") throw saved.reason;
      throw new Error("The database transaction was rolled back.");
    }
    if (saved.status === "rejected")
      throw new CommitUnconfirmedError(saved.reason);
    return saved.value.rows[0]?.id;
  } catch (error) {
    try {
      await client.query("rollback");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
