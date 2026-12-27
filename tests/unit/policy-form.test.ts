import { describe, expect, it } from "vitest";
import { attendancePolicyForm } from "@/modules/daily/policy-form";

function form() {
  const f = new FormData();
  for (const [key, value] of Object.entries({
    batchId: "47d31a54-1945-4aa4-afb9-e584f191bf8a",
    openAt: "09:00",
    startAt: "10:00",
    graceAt: "10:15",
    cutoffAt: "12:00",
    endAt: "18:00",
    releaseOffset: "-1",
    holidays: "2026-12-25\n2026-12-31",
    checkout: "on",
  }))
    f.set(key, value);
  f.append("day", "1");
  f.append("day", "1");
  f.append("day", "2");
  return f;
}
describe("shared attendance policy validation", () => {
  it("preserves repeated weekdays, offsets and holiday form semantics", () => {
    expect(attendancePolicyForm(form()).input).toMatchObject({
      openAt: 540,
      days: [1, 2],
      releaseOffset: -1,
      holidays: ["2026-12-25", "2026-12-31"],
      checkout: true,
      verify: false,
    });
  });
  it("rejects cutoff times before the grace period", () => {
    const f = form();
    f.set("cutoffAt", "09:30");
    expect(() => attendancePolicyForm(f)).toThrow("Use the order");
  });
});
