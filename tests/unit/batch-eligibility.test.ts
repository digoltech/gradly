import { describe, expect, it } from "vitest";
import {
  batchIneligibilityReason,
  type BatchEligibilityInput,
} from "@/modules/admissions/rules";

const eligible: BatchEligibilityInput = {
  status: "active",
  endsOn: "2027-02-20",
  timeZone: "Asia/Kolkata",
  curriculumId: "curr-1",
  curriculumPublished: true,
  mentorId: "mentor-1",
  mentorStatus: "active",
  mentorHasRole: true,
  occupied: 4,
  capacity: 25,
};

describe("batchIneligibilityReason", () => {
  it("returns null for an eligible open batch", () => {
    expect(batchIneligibilityReason(eligible, "2026-12-31")).toBeNull();
    expect(
      batchIneligibilityReason(
        { ...eligible, status: "upcoming", endsOn: "2026-12-31" },
        "2026-12-31",
      ),
    ).toBeNull();
  });

  it("reports non-open status, end date, curriculum, mentor, and capacity", () => {
    expect(
      batchIneligibilityReason(
        { ...eligible, status: "completed" },
        "2026-12-31",
      ),
    ).toBe("completed");
    expect(
      batchIneligibilityReason(
        { ...eligible, endsOn: "2026-12-30" },
        "2026-12-31",
      ),
    ).toBe("ended");
    expect(
      batchIneligibilityReason(
        { ...eligible, curriculumId: null },
        "2026-12-31",
      ),
    ).toBe("no published curriculum");
    expect(
      batchIneligibilityReason(
        { ...eligible, curriculumPublished: false },
        "2026-12-31",
      ),
    ).toBe("no published curriculum");
    expect(
      batchIneligibilityReason({ ...eligible, mentorId: null }, "2026-12-31"),
    ).toBe("no active mentor");
    expect(
      batchIneligibilityReason(
        { ...eligible, mentorStatus: "suspended" },
        "2026-12-31",
      ),
    ).toBe("no active mentor");
    expect(
      batchIneligibilityReason(
        { ...eligible, mentorHasRole: false },
        "2026-12-31",
      ),
    ).toBe("no active mentor");
    expect(
      batchIneligibilityReason({ ...eligible, occupied: 25 }, "2026-12-31"),
    ).toBe("full");
  });
});
