import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/workspace/save/route";
import { getSessionUser } from "@/modules/auth/server";
import { StaffActionError } from "@/modules/staff/service";
import { CommitUnconfirmedError } from "@/db/commit-statement";
import { saveCourseForm } from "@/modules/admissions/course-form";
import { saveAttendancePolicy } from "@/modules/daily/attendance";
vi.mock("@/modules/auth/server", () => ({ getSessionUser: vi.fn() }));
vi.mock("@/lib/env", () => ({ appOrigin: () => "http://localhost:3000" }));
vi.mock("@/modules/admissions/course-form", () => ({
  saveCourseForm: vi.fn(),
}));
vi.mock("@/modules/daily/attendance", () => ({
  saveAttendancePolicy: vi.fn(),
}));
vi.mock("@/modules/daily/policy-form", () => ({
  attendancePolicyForm: () => ({ batchId: "batch", input: {} }),
}));
vi.mock("@/db", () => ({ getDb: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

function request(
  operation: string,
  intent = operation,
  origin = "http://localhost:3000",
) {
  const body = new FormData();
  body.set("intent", intent);
  return new Request(
    "http://localhost:3000/api/workspace/save?operation=" + operation,
    { method: "POST", headers: { origin }, body },
  );
}
describe("direct staff save responses", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "staff",
      name: "Staff",
      email: "staff@example.test",
      emailVerified: true,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    vi.mocked(saveAttendancePolicy).mockResolvedValue(undefined);
  });
  it("returns forbidden when the transaction rejects a non-admin course operation", async () => {
    vi.mocked(saveCourseForm).mockRejectedValue(
      new StaffActionError("FORBIDDEN"),
    );
    expect((await POST(request("course"))).status).toBe(403);
    expect(saveCourseForm).toHaveBeenCalledOnce();
  });
  it("rejects missing or unverified sessions before mutation", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);
    expect((await POST(request("course"))).status).toBe(403);
    expect(saveCourseForm).not.toHaveBeenCalled();
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "staff",
      name: "Staff",
      email: "staff@example.test",
      emailVerified: false,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    expect((await POST(request("attendance-policy"))).status).toBe(403);
    expect(saveAttendancePolicy).not.toHaveBeenCalled();
  });
  it("rejects mismatched form intents and untrusted origins before mutation", async () => {
    expect((await POST(request("attendance-policy", "mark"))).status).toBe(400);
    expect(
      (
        await POST(
          request(
            "attendance-policy",
            "attendance-policy",
            "https://untrusted.example",
          ),
        )
      ).status,
    ).toBe(403);
    expect(saveAttendancePolicy).not.toHaveBeenCalled();
  });
  it("returns confirmation only after the existing authorized action completes", async () => {
    let complete: (() => void) | undefined;
    vi.mocked(saveAttendancePolicy).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const pending = POST(request("attendance-policy"));
    await vi.waitFor(() => expect(saveAttendancePolicy).toHaveBeenCalledOnce());
    complete!();
    const response = await pending;
    expect(await response.json()).toEqual({ success: true, message: "Saved." });
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });
  it("asks for verification instead of a blind retry when commit confirmation is lost", async () => {
    vi.mocked(saveAttendancePolicy).mockRejectedValue(
      new CommitUnconfirmedError(),
    );
    const response = await POST(request("attendance-policy"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({
      success: false,
      message:
        "The save could not be confirmed. Refresh the page before trying again.",
    });
  });
});
