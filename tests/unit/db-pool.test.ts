import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";
import { createPool, warmPool } from "@/db/runtime";

describe("PostgreSQL TCP TLS negotiation", () => {
  it("uses direct TLS for Neon and preserves explicit settings and other hosts", async () => {
    const neon = createPool(
      "postgresql://user:password@ep-example.neon.tech/db?sslmode=require",
    );
    const explicit = createPool(
      "postgresql://user:password@ep-example.neon.tech/db?sslmode=require&sslnegotiation=postgres",
    );
    const local = createPool("postgresql://user:password@localhost/db");
    expect(
      new URL(neon.options.connectionString!).searchParams.get(
        "sslnegotiation",
      ),
    ).toBe("direct");
    expect(neon.options.pipeline).toBe(true);
    expect(
      new URL(explicit.options.connectionString!).searchParams.get(
        "sslnegotiation",
      ),
    ).toBe("postgres");
    expect(
      new URL(local.options.connectionString!).searchParams.has(
        "sslnegotiation",
      ),
    ).toBe(false);
    await Promise.all([neon.end(), explicit.end(), local.end()]);
  });
});

describe("database startup warmup", () => {
  it("holds distinct clients until their probe completes and releases each", async () => {
    const releases = Array.from({ length: 4 }, () => vi.fn());
    const connect = vi.fn();
    const probes: (() => void)[] = [];
    releases.forEach((release) =>
      connect.mockResolvedValueOnce({
        release,
        query: () => new Promise<void>((resolve) => probes.push(resolve)),
      }),
    );
    const warming = warmPool({ connect } as unknown as Pool);
    await Promise.resolve();
    expect(connect).toHaveBeenCalledTimes(4);
    releases.forEach((release) => expect(release).not.toHaveBeenCalled());
    probes.forEach((resolve) => resolve());
    await warming;
    releases.forEach((release) => expect(release).toHaveBeenCalledOnce());
  });

  it("releases a client whose warmup query fails", async () => {
    const release = vi.fn();
    const connect = vi.fn().mockResolvedValue({
      release,
      query: vi.fn().mockRejectedValue(new Error("offline")),
    });
    await expect(warmPool({ connect } as unknown as Pool)).rejects.toThrow(
      "offline",
    );
    expect(release).toHaveBeenCalledTimes(4);
  });
});
