import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/workspace/prepare/route";
import { getSessionUser } from "@/modules/auth/server";

vi.mock("@/modules/auth/server", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/env", () => ({ appOrigin: () => "http://localhost:3000" }));

function request(origin = "http://localhost:3000") {
  return new Request("http://localhost:3000/api/workspace/prepare", {
    method: "POST",
    headers: { origin },
  });
}

describe("editor connection preparation", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("rejects another origin before doing a session lookup", async () => {
    expect((await POST(request("https://untrusted.example"))).status).toBe(403);
    expect(getSessionUser).not.toHaveBeenCalled();
  });

  it("returns no identity data and requires a current verified session", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
    expect((await POST(request())).status).toBe(403);
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "staff",
      name: "Staff",
      email: "staff@example.test",
      emailVerified: true,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const response = await POST(request());
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("handles a database interruption without returning a successful preparation", async () => {
    vi.mocked(getSessionUser).mockRejectedValue(new Error("offline"));
    expect((await POST(request())).status).toBe(503);
  });
});
