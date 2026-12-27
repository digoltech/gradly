import { describe, expect, it, vi } from "vitest";
import { sql } from "drizzle-orm";
import type { Pool } from "pg";
import {
  commitGuardedStatement,
  CommitUnconfirmedError,
} from "@/db/commit-statement";

function fixture() {
  const query = vi.fn();
  const release = vi.fn();
  const pool = {
    connect: vi.fn().mockResolvedValue({ query, release }),
  } as unknown as Pool;
  return { pool, query, release };
}

describe("guarded TCP commit", () => {
  it("keeps values parameterized and waits for commit before returning the saved id", async () => {
    const { pool, query, release } = fixture();
    let commit: ((value: { command: string }) => void) | undefined;
    query
      .mockResolvedValueOnce({ command: "SELECT" })
      .mockResolvedValueOnce({ rows: [{ id: "saved" }] })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            commit = resolve;
          }),
      );
    const value = "quotes ' and \\ ; commit; --";
    let finished = false;
    const pending = commitGuardedStatement(
      pool,
      sql`select 1`,
      sql`select ${value} as id`,
    ).then((id) => {
      finished = true;
      return id;
    });
    await vi.waitFor(() => expect(query).toHaveBeenCalledTimes(3));
    expect(query.mock.calls[1][0]).toEqual({
      text: "select $1 as id",
      values: [value],
    });
    expect(finished).toBe(false);
    expect(release).not.toHaveBeenCalled();
    commit!({ command: "COMMIT" });
    expect(await pending).toBe("saved");
    expect(release).toHaveBeenCalledWith(false);
  });

  it("does not send a business write when transaction opening or a guard fails", async () => {
    const { pool, query, release } = fixture();
    query
      .mockRejectedValueOnce(new Error("guard failed"))
      .mockResolvedValueOnce({ command: "ROLLBACK" });
    await expect(
      commitGuardedStatement(pool, sql`select 1`, sql`select 'write' as id`),
    ).rejects.toThrow("guard failed");
    expect(query).toHaveBeenCalledTimes(2);
    expect(query.mock.calls[1][0]).toBe("rollback");
    expect(release).toHaveBeenCalledWith(false);
  });

  it("propagates a failed write when PostgreSQL rolls back its queued commit", async () => {
    const { pool, query } = fixture();
    query
      .mockResolvedValueOnce({ command: "SELECT" })
      .mockRejectedValueOnce(new Error("audit rejected"))
      .mockResolvedValueOnce({ command: "ROLLBACK" })
      .mockResolvedValueOnce({ command: "ROLLBACK" });
    await expect(
      commitGuardedStatement(pool, sql`select 1`, sql`select 'write' as id`),
    ).rejects.toThrow("audit rejected");
    expect(query).toHaveBeenCalledTimes(4);
  });

  it("never reports a saved id when the commit response is lost, and discards a broken connection", async () => {
    const { pool, query, release } = fixture();
    query
      .mockResolvedValueOnce({ command: "SELECT" })
      .mockResolvedValueOnce({ rows: [{ id: "saved" }] })
      .mockRejectedValueOnce(new Error("connection lost"))
      .mockRejectedValueOnce(new Error("connection closed"));
    await expect(
      commitGuardedStatement(pool, sql`select 1`, sql`select 'write' as id`),
    ).rejects.toBeInstanceOf(CommitUnconfirmedError);
    expect(query).toHaveBeenCalledTimes(4);
    expect(release).toHaveBeenCalledWith(true);
  });

  it("rejects a rollback command tag even if a row was returned before it", async () => {
    const { pool, query } = fixture();
    query
      .mockResolvedValueOnce({ command: "SELECT" })
      .mockResolvedValueOnce({ rows: [{ id: "saved" }] })
      .mockResolvedValueOnce({ command: "ROLLBACK" })
      .mockResolvedValueOnce({ command: "ROLLBACK" });
    await expect(
      commitGuardedStatement(pool, sql`select 1`, sql`select 'write' as id`),
    ).rejects.toThrow("rolled back");
  });
});
