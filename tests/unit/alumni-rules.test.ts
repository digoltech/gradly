import { describe, expect, it } from "vitest";
import { alumniStep1Schema, alumniStep2Schema } from "@/modules/alumni/rules";
import { safeAuthDestination } from "@/modules/auth/schemas";

describe("alumni registration schemas", () => {
  it("validates step 1 contact details", () => {
    expect(
      alumniStep1Schema.parse({
        name: "  Riya Shah ",
        phone: "+91 98765 43210",
      }),
    ).toEqual({ name: "Riya Shah", phone: "+91 98765 43210" });
    expect(
      alumniStep1Schema.safeParse({ name: "R", phone: "1234567890" }).success,
    ).toBe(false);
    expect(
      alumniStep1Schema.safeParse({ name: "Riya Shah", phone: "abc12345" })
        .success,
    ).toBe(false);
  });

  it("validates step 2 internship and education details", () => {
    expect(
      alumniStep2Schema.parse({
        program: "Digital Marketing",
        internshipYear: "2024",
        college: "Sample College",
        degree: "B.Com",
      }),
    ).toEqual({
      program: "Digital Marketing",
      batch: "",
      internshipYear: 2024,
      college: "Sample College",
      degree: "B.Com",
    });
    expect(
      alumniStep2Schema.parse({
        program: "Python Programming",
        batch: "  PY-2026-Q4 ",
        internshipYear: "2026",
        college: "Sample College",
        degree: "BCA",
      }),
    ).toEqual({
      program: "Python Programming",
      batch: "PY-2026-Q4",
      internshipYear: 2026,
      college: "Sample College",
      degree: "BCA",
    });
    expect(
      alumniStep2Schema.safeParse({
        program: "Digital Marketing",
        internshipYear: "24",
        college: "Sample College",
        degree: "B.Com",
      }).success,
    ).toBe(false);
  });

  it("allowlists alumni destinations without allowing open redirects", () => {
    expect(safeAuthDestination("/alumni")).toBe("/alumni");
    expect(safeAuthDestination("/alumni/register")).toBe("/alumni/register");
    expect(safeAuthDestination("//evil.example/alumni")).toBe("/workspace");
    expect(safeAuthDestination("/alumni?next=https://evil.example")).toBe(
      "/alumni",
    );
  });
});
