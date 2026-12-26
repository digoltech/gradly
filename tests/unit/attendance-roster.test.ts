import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/daily/attendance-export/route";
import { rosterOptions, rosterRecords } from "@/modules/daily/roster";
import { getIdentity } from "@/modules/auth/server";

vi.mock("@/db", () => ({ getDb: vi.fn() }));
vi.mock("@/modules/auth/server", () => ({ getIdentity: vi.fn() }));
vi.mock("@/lib/env", () => ({ appOrigin: () => "http://localhost:3000" }));
vi.mock("@/modules/daily/roster", async (original) => ({
  ...(await original<typeof import("@/modules/daily/roster")>()),
  rosterRecords: vi.fn(),
}));

const batch = "47d31a54-1945-4aa4-afb9-e584f191bf8a";
const request = (scope: string) =>
  new Request("http://localhost:3000/api/daily/attendance-export", {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      scope,
      ids: [batch],
      query: `batch=${batch}&date=2026-12-01&view=admin&q=absent&sort=in&dir=desc`,
    }),
  });

describe("attendance roster pagination and exports", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(rosterRecords).mockResolvedValue([]);
    vi.mocked(getIdentity).mockResolvedValue({
      id: "mentor",
      roles: ["mentor"],
      name: "",
      email: "",
      emailVerified: true,
    });
  });

  it("preserves batch access even when a mentor requests the admin view", async () => {
    expect((await POST(request("all"))).status).toBe(200);
    expect(rosterRecords).toHaveBeenCalledWith(
      { batchId: batch, date: "2026-12-01", mentorId: "mentor" },
      expect.objectContaining({
        q: "",
        sort: { key: "in", direction: "desc" },
      }),
      5001,
      0,
      undefined,
    );
  });

  it("exports selected IDs across pages and filters", async () => {
    await POST(request("selected"));
    expect(rosterRecords).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ q: "" }),
      5001,
      0,
      [batch],
    );
  });

  it("preserves search for filtered exports", async () => {
    await POST(request("filtered"));
    expect(rosterRecords).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ q: "absent" }),
      5001,
      0,
      undefined,
    );
  });

  it("rejects signed-out downloads before reading rows", async () => {
    vi.mocked(getIdentity).mockResolvedValue(null);
    expect((await POST(request("all"))).status).toBe(403);
    expect(rosterRecords).not.toHaveBeenCalled();
  });

  it("normalizes invalid sort, repeated search and invalid page inputs", () => {
    expect(
      rosterOptions({ sort: "toString", q: ["a", "b"], page: "-7" }),
    ).toMatchObject({
      sort: { key: "name", direction: "asc" },
      page: 1,
      q: "",
    });
  });
});
