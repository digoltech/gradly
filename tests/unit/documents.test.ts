import { describe, expect, it } from "vitest";
import {
  activeDocumentKinds,
  defaultTitles,
  fillTemplate,
  isActiveDocumentKind,
  isLegacySeedTemplate,
  letterGrade,
  missingDocumentFields,
  renderDocument,
} from "@/modules/closure/documents";

const sampleContext = {
  name: "Sample Intern",
  internCode: "GM-2026-TEST",
  course: "Python Programming",
  batch: "PY-2026-Q4",
  startsOn: "2026-11-16",
  endsOn: "2026-12-09",
  documentNumber: "GR-TEST0001",
  organization: "Digol™ Technologies",
  issuedOn: "2026-12-31",
  score: "86.50%",
  grade: "A",
  phone: "+91 90000 00000",
  college: "Sample College, Anand",
  degree: "BCA",
  durationWeeks: "4",
  mode: "onsite",
};

describe("document generation", () => {
  it("computes letter grades from published score basis points", () => {
    expect(letterGrade(null)).toBe("N/A");
    expect(letterGrade(9500)).toBe("A+");
    expect(letterGrade(8200)).toBe("A");
    expect(letterGrade(7100)).toBe("B+");
    expect(letterGrade(6000)).toBe("B");
    expect(letterGrade(5000)).toBe("C");
    expect(letterGrade(4200)).toBe("D");
  });

  it("fills supported placeholders and rejects unsupported keys", () => {
    expect(
      fillTemplate("{{name}} · {{college}} · {{grade}}", sampleContext),
    ).toBe("Sample Intern · Sample College, Anand · A");
    expect(() => fillTemplate("{{unknownField}}", sampleContext)).toThrow(
      "supported template placeholders",
    );
  });

  it("restricts active document formats to offer, certificate, loi, and nda", () => {
    expect([...activeDocumentKinds]).toEqual([
      "offer",
      "certificate",
      "loi",
      "nda",
    ]);
    expect(isActiveDocumentKind("offer")).toBe(true);
    expect(isActiveDocumentKind("joining")).toBe(false);
    expect(isActiveDocumentKind("performance")).toBe(false);
    expect(isActiveDocumentKind("completion")).toBe(false);
    expect(isActiveDocumentKind("recommendation")).toBe(false);
  });

  it("identifies missing required document details and renders LoI with studentCount", async () => {
    expect(
      missingDocumentFields("loi", { ...sampleContext, studentCount: "" }),
    ).toEqual(["studentCount"]);
    expect(
      missingDocumentFields("offer", {
        ...sampleContext,
        college: "",
        phone: "",
      }),
    ).toEqual(["college", "phone"]);
    expect(
      missingDocumentFields("certificate", { ...sampleContext, degree: "" }),
    ).toEqual(["degree"]);
    expect(
      missingDocumentFields("loi", { ...sampleContext, studentCount: "25" }),
    ).toEqual([]);

    const loi = await renderDocument(
      defaultTitles.loi,
      "",
      { ...sampleContext, studentCount: "25" },
      false,
      { kind: "loi" },
    );
    expect(loi.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("identifies missing required document details and renders LoI with studentCount", async () => {
    expect(
      missingDocumentFields("loi", { ...sampleContext, studentCount: "" }),
    ).toEqual(["studentCount"]);
    expect(
      missingDocumentFields("offer", {
        ...sampleContext,
        college: "",
        phone: "",
      }),
    ).toEqual(["college", "phone"]);
    expect(
      missingDocumentFields("certificate", { ...sampleContext, degree: "" }),
    ).toEqual(["degree"]);
    expect(
      missingDocumentFields("loi", { ...sampleContext, studentCount: "25" }),
    ).toEqual([]);

    const loi = await renderDocument(
      defaultTitles.loi,
      "",
      { ...sampleContext, studentCount: "25" },
      false,
      { kind: "loi" },
    );
    expect(loi.subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("ignores legacy seeded Gradmy templates while keeping custom templates", () => {
    expect(
      isLegacySeedTemplate({
        kind: "offer",
        title: "Gradmy Internship Offer Letter",
        body: "Dear {{name}}, we are delighted to offer you a place in {{course}} ({{batch}}), starting {{startsOn}}.",
      }),
    ).toBe(true);
    expect(
      isLegacySeedTemplate({
        kind: "certificate",
        title: "Gradmy Certificate of Completion",
        body: "This certifies that {{name}} successfully completed the {{course}} internship program at Gradmy.",
      }),
    ).toBe(true);
    expect(
      isLegacySeedTemplate({
        kind: "offer",
        title: "Digol Custom Offer Letter",
        body: "Custom body for {{name}}",
      }),
    ).toBe(false);
    expect(isLegacySeedTemplate(undefined)).toBe(false);
  });

  it("renders valid PDFs for offer, certificate, loi, and nda", async () => {
    for (const kind of ["offer", "certificate", "loi", "nda"] as const) {
      const pdf = await renderDocument(
        defaultTitles[kind],
        "",
        sampleContext,
        kind === "certificate",
        { kind },
      );
      expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
      expect(pdf.byteLength).toBeGreaterThan(20_000);
    }
  });
});
