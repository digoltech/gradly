import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { and, desc, eq, isNull } from "drizzle-orm";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { Content, TDocumentDefinitions } from "pdfmake/interfaces";
import type { GradmyDb } from "@/db/runtime";
import {
  alumniProfiles,
  completionDecisions,
  courses,
  documentTemplates,
  enrollments,
  internProfiles,
  issuedDocuments,
  notification,
  scorecards,
} from "@/db/schema";
import { readSettings } from "@/modules/settings/service";
import { AdmissionError } from "@/modules/admissions/rules";
import { adminChange, audit } from "@/modules/admissions/service";
import { connectObjectStorage } from "@/modules/files/neon-storage";
import { localClock } from "@/modules/daily/attendance";
import { enrollmentRecord } from "./performance";

type Kind = typeof issuedDocuments.$inferSelect.kind;
export const activeDocumentKinds = [
  "offer",
  "certificate",
  "loi",
  "nda",
] as const;
export type ActiveDocumentKind = (typeof activeDocumentKinds)[number];
export function isActiveDocumentKind(kind: string): kind is ActiveDocumentKind {
  return activeDocumentKinds.some((item) => item === kind);
}
const OFFICE_ADDRESS =
  "Third Floor, Central Hub, Opp. A-1 Hall, Above Bansal Mall, Nanikhodiyar, Anand, Gujarat 388001";
const COMPANY_LEGAL = "Digol™ Technologies";
const COMPANY_UPPER = "DIGOL™ TECHNOLOGIES";
const ACCENT_BLUE = "#1B5699";
const INK = "#151313";
const MUTED = "#475569";

export const defaultTitles: Record<Kind, string> = {
  offer: "Internship offer letter",
  joining: "Joining letter",
  performance: "Performance report",
  completion: "Internship completion letter",
  recommendation: "Recommendation letter",
  certificate: "Internship completion certificate",
  loi: "Letter of intent (LoI)",
  nda: "Internship engagement letter & NDA",
};

const fields = [
  "name",
  "internCode",
  "course",
  "batch",
  "startsOn",
  "endsOn",
  "documentNumber",
  "organization",
  "issuedOn",
  "score",
  "grade",
  "phone",
  "college",
  "degree",
  "durationWeeks",
  "mode",
  "studentCount",
] as const;
export const documentFields = fields.join(", ");

export type DocumentDetailsInput = {
  studentCount?: number | null;
  college?: string;
  degree?: string;
  phone?: string;
  grade?: string;
  startsOn?: string;
  endsOn?: string;
  batch?: string;
  internCode?: string;
  durationWeeks?: number | null;
};

export const allowedGrades = ["A+", "A", "B+", "B", "C", "D"] as const;

const fieldLabels: Record<string, string> = {
  name: "Intern name",
  internCode: "Intern ID",
  course: "Program / course",
  startsOn: "Start date",
  endsOn: "End date",
  durationWeeks: "Duration (weeks)",
  college: "College / institution",
  degree: "Degree / department",
  phone: "Phone number",
  studentCount: "Number of students",
};

export function missingDocumentFields(
  kind: Kind,
  context: Record<string, string>,
): string[] {
  const requiredByKind: Record<Kind, readonly string[]> = {
    offer: ["name", "college", "phone", "course", "startsOn", "endsOn"],
    certificate: ["name", "course", "college", "degree", "startsOn", "endsOn"],
    loi: ["college", "course", "durationWeeks", "startsOn", "studentCount"],
    nda: [
      "name",
      "college",
      "degree",
      "internCode",
      "phone",
      "course",
      "startsOn",
      "endsOn",
    ],
    joining: ["name", "course", "startsOn"],
    performance: ["name", "course"],
    completion: ["name", "course", "startsOn", "endsOn"],
    recommendation: ["name", "course"],
  };
  return requiredByKind[kind].filter((key) => !(context[key] ?? "").trim());
}

const fallback: Record<Kind, string> = {
  offer:
    "It gives us great pleasure to inform you that you have been selected by Digol™ Technologies as a {{course}} Intern for batch {{batch}} ({{startsOn}} to {{endsOn}}), located at " +
    OFFICE_ADDRESS +
    ".",
  joining:
    "This letter confirms that {{name}} (Intern ID: {{internCode}}) joined Digol™ Technologies for the {{course}} internship in batch {{batch}}, commencing on {{startsOn}} ({{mode}} mode) and scheduled through {{endsOn}}.",
  performance:
    "This report confirms that {{name}} (Intern ID: {{internCode}}) completed evaluated internship work in {{course}} (batch {{batch}}) at Digol™ Technologies from {{startsOn}} to {{endsOn}}. Published overall score: {{score}} (Grade: {{grade}}).",
  completion:
    "Digol™ Technologies confirms that {{name}} (Intern ID: {{internCode}}) successfully completed the {{course}} internship ({{batch}}) from {{startsOn}} to {{endsOn}}, facilitated in coordination with {{college}}.",
  recommendation:
    "Digol™ Technologies is pleased to recommend {{name}} (Intern ID: {{internCode}}) following successful completion of the {{course}} internship from {{startsOn}} to {{endsOn}}. Published overall score: {{score}} (Grade: {{grade}}).",
  certificate:
    "THIS IS TO CERTIFY THAT {{name}} HAS SUCCESSFULLY COMPLETED THE {{course}} INTERNSHIP TRAINING COURSE FOR {{degree}} CONDUCTED BY DIGOL™ TECHNOLOGIES, FACILITATED BY {{college}}, FROM {{startsOn}} TO {{endsOn}} AT " +
    OFFICE_ADDRESS.toUpperCase() +
    ".",
  loi:
    "Digol™ Technologies, " +
    OFFICE_ADDRESS +
    ", is desirous of partnering as a Skill Knowledge Provider with {{college}} to offer internship opportunities for the {{course}} program ({{durationWeeks}} weeks, commencing {{startsOn}}).",
  nda: "Following your evaluation and academic screening, Digol™ Technologies offers you a formal internship engagement as a {{course}} Intern ({{batch}}, {{startsOn}} to {{endsOn}}), governed by the confidentiality, work-for-hire IP ownership, non-solicitation, and institutional reporting terms set out in this agreement.",
};

const tags = /\{\{\s*([A-Za-z]+)\s*\}\}/g;
export function fillTemplate(value: string, context: Record<string, string>) {
  return value.replace(tags, (_, key: string) => {
    if (!fields.some((field) => field === key))
      throw new AdmissionError("Use supported template placeholders only.");
    return context[key] ?? "";
  });
}

export function letterGrade(overallBps: number | null | undefined): string {
  if (overallBps == null) return "N/A";
  if (overallBps >= 9000) return "A+";
  if (overallBps >= 8000) return "A";
  if (overallBps >= 7000) return "B+";
  if (overallBps >= 6000) return "B";
  if (overallBps >= 5000) return "C";
  return "D";
}

function formatDisplayDate(value: string | undefined): string {
  if (!value) return "";
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;
  return `${match[3]}/${match[2]}/${match[1]}`;
}

let cachedAssets: { letterhead: string; watermark: string } | null = null;
async function brandAssets() {
  if (cachedAssets) return cachedAssets;
  const dir = path.join(process.cwd(), "src/modules/closure/assets");
  const [lh, wm] = await Promise.all([
    readFile(path.join(dir, "digol-letterhead.png")),
    readFile(path.join(dir, "digol-watermark.png")),
  ]);
  cachedAssets = {
    letterhead: `data:image/png;base64,${lh.toString("base64")}`,
    watermark: `data:image/png;base64,${wm.toString("base64")}`,
  };
  return cachedAssets;
}

function signatoryBlock(label = "Yours sincerely,"): Content {
  return {
    stack: [
      { text: label, fontSize: 10.5, margin: [0, 0, 0, 4] },
      { text: COMPANY_UPPER, fontSize: 10.5, bold: true },
      { text: "AUTHORIZED SIGNATORY", fontSize: 10.5, bold: true },
    ],
    alignment: "right",
    lineHeight: 1.3,
    margin: [0, 32, 0, 24],
    unbreakable: true,
  };
}

function metadataRow(
  issuedOn: string,
  documentNumber: string,
  leftPrefix = "ISSUED ON: ",
  rightPrefix = "ID NO: ",
): Content {
  return {
    columns: [
      {
        text: [
          { text: leftPrefix, bold: true, color: ACCENT_BLUE },
          {
            text: issuedOn,
            bold: true,
            color: ACCENT_BLUE,
            decoration: "underline",
          },
        ],
        fontSize: 10.5,
      },
      {
        text: [
          { text: rightPrefix, bold: true, color: ACCENT_BLUE },
          {
            text: documentNumber,
            bold: true,
            color: ACCENT_BLUE,
            decoration: "underline",
          },
        ],
        fontSize: 10.5,
        alignment: "right",
      },
    ],
    margin: [0, 0, 0, 28],
  };
}

function offerContent(context: Record<string, string>): Content[] {
  const name = context.name || "";
  const college = context.college || "";
  const phone = context.phone || "";
  const course = context.course || "";
  const startsOn = formatDisplayDate(context.startsOn);
  const endsOn = formatDisplayDate(context.endsOn);
  const issuedOn = formatDisplayDate(context.issuedOn);
  return [
    {
      text: [
        { text: "Date: ", bold: true },
        issuedOn,
        context.documentNumber ? `   |   Ref: ${context.documentNumber}` : "",
      ],
      fontSize: 10,
      color: MUTED,
      alignment: "right",
      margin: [0, 0, 0, 14],
    },
    {
      stack: [
        "To,",
        { text: name, bold: true },
        ...(college ? [college.toUpperCase()] : []),
        ...(phone ? [phone] : []),
      ],
      fontSize: 10.5,
      lineHeight: 1.35,
      margin: [0, 0, 0, 20],
    },
    {
      text: `Dear ${name},`,
      fontSize: 11,
      margin: [0, 0, 0, 14],
    },
    {
      text: [
        "It gives me great pleasure to inform you that you have been selected by ",
        { text: COMPANY_LEGAL, bold: true },
        " as a ",
        { text: `${course} Intern`, bold: true },
        ...(context.batch ? [` (Batch ${context.batch})`] : []),
        ...(startsOn && endsOn ? [` from ${startsOn} to ${endsOn}`] : []),
        `, to be located at ${COMPANY_LEGAL}, ${OFFICE_ADDRESS}.`,
      ],
      fontSize: 11,
      lineHeight: 1.45,
      alignment: "justify",
      margin: [0, 0, 0, 12],
    },
    signatoryBlock("Yours sincerely,"),
    {
      stack: [
        {
          text: "Student declaration and acceptance of offer:",
          bold: true,
          fontSize: 10.5,
          margin: [0, 0, 0, 6],
        },
        {
          text: "I have read the terms and conditions and information regarding my Internship offer letter. I affirm that I accept the offer and will join the above-mentioned company on said date.",
          fontSize: 10.5,
          lineHeight: 1.4,
          margin: [0, 0, 0, 28],
        },
        {
          text: "Signature: .............................................",
          fontSize: 10.5,
          margin: [0, 0, 0, 18],
        },
        {
          text: "Date: ..................................",
          fontSize: 10.5,
        },
      ],
      margin: [0, 24, 0, 0],
      unbreakable: true,
    },
  ];
}

function certificateContent(context: Record<string, string>): Content[] {
  const name = (context.name || "").toUpperCase();
  const course = (context.course || "").toUpperCase();
  const degree = (context.degree || "").toUpperCase();
  const college = (context.college || "").toUpperCase();
  const grade = context.grade && context.grade !== "N/A" ? context.grade : "";
  const startsOn = formatDisplayDate(context.startsOn);
  const endsOn = formatDisplayDate(context.endsOn);
  const issuedOn = formatDisplayDate(context.issuedOn);
  const certBodyParts: Content[] = [
    "THIS IS TO CERTIFY THAT ",
    { text: name, bold: true },
    " HAS SUCCESSFULLY COMPLETED THE ",
    { text: `${course} `, bold: true },
    "INTERNSHIP TRAINING COURSE",
    ...(grade
      ? [
          " WITH A GRADE OF ",
          { text: grade, bold: true, decoration: "underline" as const },
        ]
      : []),
    ...(degree ? [" FOR ", { text: degree, bold: true }] : []),
    ` CONDUCTED BY ${COMPANY_UPPER}`,
    ...(college ? [" FACILITATED BY ", { text: college, bold: true }] : []),
    ...(startsOn && endsOn ? [` FROM ${startsOn} TO ${endsOn}`] : []),
    ` AT ${COMPANY_UPPER}, ${OFFICE_ADDRESS.toUpperCase()}.`,
  ];
  return [
    metadataRow(issuedOn, context.documentNumber || ""),
    {
      text: "INTERNSHIP COMPLETION CERTIFICATE",
      fontSize: 15,
      bold: true,
      alignment: "center",
      decoration: "underline",
      margin: [0, 24, 0, 38],
    },
    {
      text: certBodyParts,
      fontSize: 12,
      lineHeight: 1.65,
      alignment: "justify",
      margin: [8, 0, 8, 56],
    },
    {
      stack: [
        {
          text: "CERTIFIED BY:",
          fontSize: 10.5,
          bold: true,
          margin: [0, 0, 0, 6],
        },
        {
          text: COMPANY_UPPER,
          fontSize: 10.5,
          bold: true,
          margin: [0, 0, 0, 4],
        },
        {
          text: "AUTHORIZED SIGNATORY",
          fontSize: 10.5,
          bold: true,
          margin: [0, 0, 0, 34],
        },
        {
          canvas: [
            {
              type: "line",
              x1: 0,
              y1: 0,
              x2: 180,
              y2: 0,
              lineWidth: 1,
              lineColor: INK,
            },
          ],
          margin: [0, 0, 0, 6],
        },
        { text: "SIGN AND SEAL", fontSize: 10, bold: true },
      ],
      margin: [8, 24, 0, 0],
      unbreakable: true,
    },
  ];
}

function loiContent(context: Record<string, string>): Content[] {
  const college = context.college || "[College / Institution Name]";
  const course = context.course || "[Program Name]";
  const durationWeeks = context.durationWeeks || "[Duration]";
  const startsOn = formatDisplayDate(context.startsOn) || "[Start Date]";
  const issuedOn = formatDisplayDate(context.issuedOn);
  return [
    {
      text: [
        { text: "Date: ", bold: true },
        issuedOn,
        context.documentNumber ? `   |   Ref: ${context.documentNumber}` : "",
      ],
      fontSize: 10,
      color: MUTED,
      alignment: "right",
      margin: [0, 0, 0, 14],
    },
    {
      stack: [
        "To,",
        "The Principal / Dean / Head of Department,",
        { text: college.toUpperCase(), bold: true },
      ],
      fontSize: 10.5,
      lineHeight: 1.4,
      margin: [0, 0, 0, 18],
    },
    {
      text: "Subject: Letter of Intent to be a Skill Knowledge Provider.",
      fontSize: 11,
      bold: true,
      margin: [0, 0, 0, 14],
    },
    {
      text: "Dear Sir / Madam,",
      fontSize: 11,
      margin: [0, 0, 0, 12],
    },
    {
      text: [
        { text: COMPANY_UPPER, bold: true },
        `, ${OFFICE_ADDRESS}, is desirous of becoming a Skill Knowledge Partner of `,
        { text: college.toUpperCase(), bold: true },
        " and providing structured internship opportunities to students.",
      ],
      fontSize: 10.5,
      lineHeight: 1.45,
      alignment: "justify",
      margin: [0, 0, 0, 10],
    },
    {
      text: [
        "We would be providing internship opportunities to up to ",
        { text: context.studentCount || "______________________", bold: true },
        " students for the ",
        { text: `${course} `, bold: true },
        "course.",
      ],
      fontSize: 10.5,
      lineHeight: 1.45,
      margin: [0, 0, 0, 10],
    },
    {
      text: [
        "We understand that the course commences on ",
        { text: startsOn, bold: true },
        " and runs for a duration of ",
        { text: `${durationWeeks} week(s)`, bold: true },
        ".",
      ],
      fontSize: 10.5,
      lineHeight: 1.45,
      margin: [0, 0, 0, 10],
    },
    {
      text: "As an organization, we shall provide opportunities to students towards achieving the desired learning outcomes. We understand that the minimum number of hours a student needs to spend on the learning outcome will be as per the academic credits assigned for the internship.",
      fontSize: 10.5,
      lineHeight: 1.45,
      alignment: "justify",
      margin: [0, 0, 0, 10],
    },
    {
      text: "We shall share the Completion Letter with the names of the students and course once the batch is finalized.",
      fontSize: 10.5,
      lineHeight: 1.45,
      margin: [0, 0, 0, 10],
    },
    signatoryBlock("Yours sincerely,"),
  ];
}

function ndaClause(heading: string, paragraphs: Content[]): Content {
  return {
    stack: [
      {
        text: heading,
        bold: true,
        fontSize: 10,
        color: ACCENT_BLUE,
        margin: [0, 8, 0, 3],
      },
      ...paragraphs.map((item) => ({
        text: item,
        fontSize: 9.2,
        lineHeight: 1.3,
        alignment: "justify" as const,
        margin: [0, 0, 0, 4] as [number, number, number, number],
      })),
    ],
    unbreakable: true,
  };
}

function ndaContent(context: Record<string, string>): Content[] {
  const name = context.name || "[Intern Name]";
  const college = context.college || "[College / Institution]";
  const degree = context.degree || "[Degree / Department]";
  const internCode = context.internCode || "[Enrollment ID]";
  const phone = context.phone || "[Mobile Number]";
  const course = context.course || "[Program]";
  const durationWeeks = context.durationWeeks || "";
  const startsOn = formatDisplayDate(context.startsOn) || "[Start Date]";
  const endsOn = formatDisplayDate(context.endsOn) || "[End Date]";
  const issuedOn = formatDisplayDate(context.issuedOn);
  return [
    {
      text: "INTERNSHIP ENGAGEMENT LETTER & CONFIDENTIALITY AGREEMENT (NDA)",
      fontSize: 12.5,
      bold: true,
      alignment: "center",
      color: ACCENT_BLUE,
      margin: [0, 0, 0, 12],
    },
    {
      columns: [
        { text: [{ text: "Date: ", bold: true }, issuedOn], fontSize: 10 },
        {
          text: [{ text: "Ref: ", bold: true }, context.documentNumber || ""],
          fontSize: 10,
          alignment: "right",
        },
      ],
      margin: [0, 0, 0, 10],
    },
    {
      stack: [
        { text: "To,", bold: true },
        `Intern Name: ${name}`,
        `Institution: ${college}`,
        `Department / Course: ${degree}`,
        `Intern / Enrollment ID: ${internCode}`,
        `Contact: ${phone}`,
      ],
      fontSize: 10,
      lineHeight: 1.35,
      margin: [0, 0, 0, 12],
    },
    { text: `Dear ${name},`, fontSize: 10, margin: [0, 0, 0, 6] },
    {
      text: `Following your evaluation and academic screening, we are pleased to offer you a formal industry learning engagement as a ${course} Intern at ${COMPANY_LEGAL}. This program is structured to bridge classroom fundamentals with real-world production workflows, agile execution, and enterprise delivery standards.`,
      fontSize: 9.8,
      lineHeight: 1.38,
      alignment: "justify",
      margin: [0, 0, 0, 6],
    },
    ndaClause("1. Internship Structural Framework", [
      [
        { text: "Program Tenure: ", bold: true },
        `${durationWeeks ? `${durationWeeks}-week ` : ""}structured practical track running from ${startsOn} to ${endsOn}${context.batch ? ` (Batch ${context.batch})` : ""}.`,
      ],
      [
        { text: "Curriculum & Deliverables: ", bold: true },
        `Structured learning, daily practice, assignments, assessments, and a capstone project aligned with the published ${course} curriculum.`,
      ],
      [
        { text: "Certification Criteria: ", bold: true },
        "Issuance of the formal Internship Completion Certificate and academic project evaluation sign-off is contingent upon meeting required attendance, completing assigned capstone deliverables, and adhering to company security protocols.",
      ],
    ]),
    {
      text: "INTELLECTUAL PROPERTY & STRICT CONFIDENTIALITY AGREEMENT (NDA)",
      fontSize: 11,
      bold: true,
      alignment: "center",
      margin: [0, 14, 0, 4],
    },
    {
      text: "Given that you may interact with internal infrastructure, development frameworks, proprietary codebases, campaign data, and live operational workflows, your engagement is governed by the following binding terms:",
      fontSize: 9.8,
      lineHeight: 1.38,
      alignment: "justify",
      margin: [0, 0, 0, 4],
    },
    ndaClause("2. Absolute Ownership of Work Product & Technical Assets", [
      [
        { text: "Work-for-Hire Clause: ", bold: true },
        `Any and all source code, software architecture, designs, API endpoints, database schemas, scripts, campaign assets, workflows, or documentation created, modified, or conceptualized during this tenure constitute "Work-for-Hire" and belong solely and exclusively to ${COMPANY_LEGAL}.`,
      ],
      [
        { text: "Waiver of Claims: ", bold: true },
        `You irrevocably waive any present or future claims to royalties, authorship rights, residual fees, or additional compensation regarding assets developed during your tenure. ${COMPANY_LEGAL} retains full rights to license, modify, deploy, or distribute such outputs.`,
      ],
    ]),
    ndaClause("3. Data Security, Privacy & Non-Disclosure", [
      [
        { text: "Complete Data Privacy: ", bold: true },
        "You are strictly prohibited from copying, downloading, exporting, or duplicating company information, internal code, datasets, API keys, client details, or operational strategies onto personal storage systems or public cloud repositories.",
      ],
      [
        { text: "Prohibition of Public Disclosure: ", bold: true },
        `Proprietary source code, internal architecture, and client data may not be published on social platforms, portfolios, or public channels. You may state your role and general stack (e.g., ${course} Intern at ${COMPANY_LEGAL}) on professional networks such as LinkedIn without disclosing proprietary details.`,
      ],
    ]),
    ndaClause("4. Non-Solicitation & Zero Client Contact", [
      `Under no circumstances may you directly or indirectly contact, solicit, or offer independent services to any past, current, or active client of ${COMPANY_LEGAL} or its affiliated brands.`,
      "Any unauthorized attempt to bypass company boundaries to solicit clients will result in immediate termination without certificate issuance and potential legal proceedings for breach of confidentiality and trust.",
    ]),
    ndaClause("5. Institutional Reporting & Legal Consequences", [
      [
        { text: "Academic Misconduct Reporting: ", bold: true },
        `Any material violation of data privacy, IP ownership, or client protection terms may result in immediate cancellation of the internship, permanent blacklisting, and written notification to your academic institution (${college}).`,
      ],
      [
        { text: "Legal Action: ", bold: true },
        "The company reserves the right to pursue legal remedies under the Information Technology (IT) Act, 2000, and applicable intellectual property statutes for damages and commercial losses.",
      ],
    ]),
    {
      stack: [
        { text: `For ${COMPANY_LEGAL},`, fontSize: 10, margin: [0, 14, 0, 18] },
        { text: "Faizal Vahora", fontSize: 10.5, bold: true },
        { text: "Founder & CEO", fontSize: 9.8 },
        { text: COMPANY_LEGAL, fontSize: 9.8 },
        { text: "Anand, Gujarat", fontSize: 9.8 },
      ],
      unbreakable: true,
    },
    {
      stack: [
        {
          text: "INTERN FORMAL ACCEPTANCE & DECLARATION",
          fontSize: 11,
          bold: true,
          decoration: "underline",
          margin: [0, 22, 0, 8],
        },
        {
          text: `I, ${name}, a student of ${college}${degree ? ` pursuing ${degree}` : ""}, hereby state that I have read, understood, and accepted all guidelines, security frameworks, and confidentiality obligations set out in this Internship Engagement Letter & NDA.`,
          fontSize: 9.8,
          lineHeight: 1.4,
          alignment: "justify",
          margin: [0, 0, 0, 6],
        },
        {
          text: `I agree that all technical modules, code architectures, and digital assets created or accessed during my tenure are the sole property of ${COMPANY_LEGAL}, and I shall have no independent right to copy, distribute, or commercialize them.`,
          fontSize: 9.8,
          lineHeight: 1.4,
          alignment: "justify",
          margin: [0, 0, 0, 18],
        },
        {
          columns: [
            {
              stack: [
                {
                  text: "Intern's Signature: __________________________",
                  margin: [0, 0, 0, 10],
                },
                { text: `Full Legal Name: ${name}`, margin: [0, 0, 0, 10] },
                { text: `Enrollment / Intern ID: ${internCode}` },
              ],
              fontSize: 9.8,
            },
            {
              stack: [
                { text: `College: ${college}`, margin: [0, 0, 0, 10] },
                {
                  text: "Date: __________________________",
                  margin: [0, 0, 0, 10],
                },
                { text: "Place: Anand, Gujarat" },
              ],
              fontSize: 9.8,
            },
          ],
        },
      ],
      pageBreak: "before",
      unbreakable: true,
    },
  ];
}

function genericLetterContent(
  title: string,
  body: string,
  context: Record<string, string>,
): Content[] {
  return [
    metadataRow(
      formatDisplayDate(context.issuedOn),
      context.documentNumber || "",
    ),
    {
      text: title,
      fontSize: 16,
      bold: true,
      color: ACCENT_BLUE,
      margin: [0, 0, 0, 16],
    },
    {
      text: body,
      fontSize: 11,
      lineHeight: 1.5,
      alignment: "justify",
      margin: [0, 0, 0, 20],
    },
    signatoryBlock("Yours sincerely,"),
  ];
}

const legacySeedTemplates: Partial<
  Record<Kind, { title: string; body: string }>
> = {
  offer: {
    title: "Gradmy Internship Offer Letter",
    body: "Dear {{name}}, we are delighted to offer you a place in {{course}} ({{batch}}), starting {{startsOn}}.",
  },
  certificate: {
    title: "Gradmy Certificate of Completion",
    body: "This certifies that {{name}} successfully completed the {{course}} internship program at Gradmy.",
  },
};

export function isLegacySeedTemplate(
  template: { kind: Kind; title: string; body: string } | null | undefined,
): boolean {
  if (!template) return false;
  const legacy = legacySeedTemplates[template.kind];
  return Boolean(
    legacy && template.title === legacy.title && template.body === legacy.body,
  );
}

async function latestTemplate(
  db: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
  kind: Kind,
) {
  const [row] = await db
    .select()
    .from(documentTemplates)
    .where(eq(documentTemplates.kind, kind))
    .orderBy(desc(documentTemplates.version))
    .limit(1);
  return row;
}

export async function saveDocumentTemplate(
  db: GradmyDb,
  actor: string,
  kind: Kind,
  title: string,
  body: string,
) {
  if (!isActiveDocumentKind(kind))
    throw new AdmissionError("This document format is unavailable.");
  fillTemplate(title, {});
  fillTemplate(body, {});
  return adminChange(db, actor, async (tx) => {
    const latest = await latestTemplate(tx, kind);
    const [row] = await tx
      .insert(documentTemplates)
      .values({
        kind,
        title,
        body,
        authorId: actor,
        version: (latest?.version ?? 0) + 1,
      })
      .returning();
    await audit(
      tx,
      actor,
      "document.template_published",
      "document_template",
      row.id,
    );
    return row;
  });
}

export async function renderDocument(
  title: string,
  body: string,
  context: Record<string, string>,
  certificate: boolean,
  options?: { kind?: Kind; customTemplate?: boolean },
) {
  const [{ default: pdf }, { default: fonts }, assets] = await Promise.all([
    import("pdfmake"),
    import("pdfmake/build/vfs_fonts"),
    brandAssets(),
  ]);
  const font = (file: string) => {
    const value = fonts[file];
    if (typeof value !== "string")
      throw new Error("A bundled PDF font is missing.");
    return Buffer.from(value, "base64");
  };
  pdf.setUrlAccessPolicy(() => false);
  pdf.setLocalAccessPolicy(() => false);
  pdf.addFonts({
    Roboto: {
      normal: font("Roboto-Regular.ttf"),
      bold: font("Roboto-Medium.ttf"),
      italics: font("Roboto-Italic.ttf"),
      bolditalics: font("Roboto-MediumItalic.ttf"),
    },
  });

  const resolvedKind: Kind | undefined =
    options?.kind ?? (certificate ? "certificate" : undefined);
  const useCustom = Boolean(options?.customTemplate);

  let content: Content[];
  if (!useCustom && resolvedKind === "offer") {
    content = offerContent(context);
  } else if (!useCustom && resolvedKind === "certificate") {
    content = certificateContent(context);
  } else if (!useCustom && resolvedKind === "loi") {
    content = loiContent(context);
  } else if (!useCustom && resolvedKind === "nda") {
    content = ndaContent(context);
  } else {
    content = genericLetterContent(title, body, context);
  }

  const docDefinition: TDocumentDefinitions = {
    info: { title, author: COMPANY_LEGAL },
    pageSize: "A4",
    pageOrientation: "portrait",
    // Leaves clearance for Digol letterhead header line (top) and wave footer (bottom).
    pageMargins: [54, 146, 54, 96],
    background: () => {
      const layers: Content[] = [
        {
          image: assets.letterhead,
          width: 595.28,
          height: 841.89,
          absolutePosition: { x: 0, y: 0 },
        },
      ];
      if (resolvedKind === "certificate") {
        layers.push({
          image: assets.watermark,
          width: 280,
          absolutePosition: { x: 157.64, y: 274 },
        });
      }
      return layers;
    },
    footer: (currentPage, pageCount) => ({
      stack: [
        {
          canvas: [
            {
              type: "line",
              x1: 54,
              y1: 0,
              x2: 541.28,
              y2: 0,
              lineWidth: 0.7,
              lineColor: "#5A94C8",
            },
          ],
          margin: [0, 0, 0, 8],
        },
        {
          text: `Page ${currentPage} of ${pageCount}`,
          fontSize: 9,
          color: MUTED,
          alignment: "center",
        },
      ],
      margin: [0, 0, 0, 56],
    }),
    defaultStyle: {
      font: "Roboto",
      fontSize: 10.5,
      color: INK,
      lineHeight: 1.35,
    },
    content,
  };

  return pdf.createPdf(docDefinition).getBuffer();
}

async function prepared(
  tx: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
  enrollmentId: string,
  kind: Kind,
  number: string,
  now: Date,
  details?: DocumentDetailsInput,
) {
  const record = await enrollmentRecord(tx, enrollmentId);
  const { profile, course, batch, enrollment } = record;
  const [config, rawTemplate, decisionRows, scores] = await Promise.all([
    readSettings(tx),
    latestTemplate(tx, kind),
    tx
      .select()
      .from(completionDecisions)
      .where(
        and(
          eq(completionDecisions.enrollmentId, enrollmentId),
          eq(completionDecisions.kind, "completed"),
        ),
      )
      .limit(1),
    tx
      .select()
      .from(scorecards)
      .where(eq(scorecards.enrollmentId, enrollmentId))
      .orderBy(desc(scorecards.version))
      .limit(1),
  ]);
  const template = isLegacySeedTemplate(rawTemplate) ? undefined : rawTemplate;
  const decision = decisionRows[0],
    score = scores[0];
  if (
    ["completion", "recommendation", "certificate"].includes(kind) &&
    (enrollment.state !== "completed" || !decision)
  )
    throw new AdmissionError(
      "Approve completion before issuing this document.",
    );
  if (kind === "performance" && score?.overallBps == null)
    throw new AdmissionError(
      "Publish a finalized scorecard before issuing the performance report.",
    );
  const publishedGrade = letterGrade(score?.overallBps);
  const overrideGrade =
    score?.overallBps == null &&
    details?.grade &&
    allowedGrades.some((value) => value === details.grade)
      ? details.grade
      : undefined;
  const context: Record<string, string> = {
    name: profile.name,
    internCode: profile.internCode,
    course: course.title,
    batch: batch.label,
    startsOn: enrollment.startsOn,
    endsOn: decision?.recordedEndsOn ?? enrollment.endsOn,
    documentNumber: number,
    organization: config.name,
    issuedOn: localClock(now, batch.timeZone).day,
    score:
      score?.overallBps == null
        ? "Unavailable"
        : (score.overallBps / 100).toFixed(2) + "%",
    grade: overrideGrade ?? publishedGrade,
    phone: profile.phone.trim() || details?.phone?.trim() || "",
    college: profile.college.trim() || details?.college?.trim() || "",
    degree: profile.degree.trim() || details?.degree?.trim() || "",
    durationWeeks: String(course.durationWeeks),
    mode: batch.mode,
    studentCount:
      details?.studentCount != null && details.studentCount > 0
        ? String(details.studentCount)
        : "",
  };
  return {
    record,
    template,
    decision,
    scorePublished: score?.overallBps != null,
    context,
    title: fillTemplate(template?.title ?? defaultTitles[kind], context),
    body: fillTemplate(template?.body ?? fallback[kind], context),
  };
}

export async function previewDocument(
  db: GradmyDb,
  actor: string,
  enrollmentId: string,
  kind: Kind,
) {
  return adminChange(db, actor, async (tx) => {
    const data = await prepared(tx, enrollmentId, kind, "PREVIEW", new Date());
    return {
      title: data.title,
      body: data.body,
      context: data.context,
      scorePublished: data.scorePublished,
      missing: missingDocumentFields(kind, data.context),
    };
  });
}

async function uploadIssuedPdf(objectKey: string, bytes: Uint8Array) {
  const storage = connectObjectStorage();
  try {
    await storage.client.send(
      new PutObjectCommand({
        Bucket: storage.buckets.documents,
        Key: objectKey,
        Body: bytes,
        ContentType: "application/pdf",
        ContentDisposition: "attachment",
      }),
      { abortSignal: AbortSignal.timeout(12000) },
    );
  } catch (error) {
    console.error(
      "Issued PDF storage failed.",
      error instanceof Error ? error.name : "UnknownError",
    );
    throw new AdmissionError("The PDF could not be stored.");
  } finally {
    storage.client.destroy();
  }
}

async function preparedAlumni(
  tx: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
  alumniProfileId: string,
  kind: Kind,
  number: string,
  now: Date,
  details?: DocumentDetailsInput,
) {
  const [profile] = await tx
    .select()
    .from(alumniProfiles)
    .where(eq(alumniProfiles.id, alumniProfileId))
    .limit(1);
  if (!profile?.completedAt)
    throw new AdmissionError("Student registration is incomplete.");
  const [config, rawTemplate, linkedCourse] = await Promise.all([
    readSettings(tx),
    latestTemplate(tx, kind),
    profile.courseId
      ? tx
          .select({ durationWeeks: courses.durationWeeks })
          .from(courses)
          .where(eq(courses.id, profile.courseId))
          .limit(1)
      : Promise.resolve([]),
  ]);
  const template = isLegacySeedTemplate(rawTemplate) ? undefined : rawTemplate;
  const overrideGrade =
    details?.grade && allowedGrades.some((value) => value === details.grade)
      ? details.grade
      : undefined;
  const durationWeeks =
    details?.durationWeeks && details.durationWeeks > 0
      ? String(details.durationWeeks)
      : linkedCourse[0]?.durationWeeks
        ? String(linkedCourse[0].durationWeeks)
        : "";
  const context: Record<string, string> = {
    name: profile.name,
    internCode:
      details?.internCode?.trim() ||
      "ST-" + profile.id.slice(0, 8).toUpperCase(),
    course: profile.program,
    batch:
      details?.batch?.trim() ||
      profile.batch.trim() ||
      (profile.internshipYear ? String(profile.internshipYear) : ""),
    startsOn: details?.startsOn?.trim() || "",
    endsOn: details?.endsOn?.trim() || "",
    documentNumber: number,
    organization: config.name,
    issuedOn: localClock(now, "Asia/Kolkata").day,
    score: "Unavailable",
    grade: overrideGrade ?? "N/A",
    phone: profile.phone.trim() || details?.phone?.trim() || "",
    college: profile.college.trim() || details?.college?.trim() || "",
    degree: profile.degree.trim() || details?.degree?.trim() || "",
    durationWeeks,
    mode: "",
    studentCount:
      details?.studentCount != null && details.studentCount > 0
        ? String(details.studentCount)
        : "",
  };
  return {
    profile,
    template,
    context,
    title: fillTemplate(template?.title ?? defaultTitles[kind], context),
    body: fillTemplate(template?.body ?? fallback[kind], context),
  };
}

export async function previewAlumniDocument(
  db: GradmyDb,
  actor: string,
  alumniProfileId: string,
  kind: Kind,
) {
  return adminChange(db, actor, async (tx) => {
    const data = await preparedAlumni(
      tx,
      alumniProfileId,
      kind,
      "PREVIEW",
      new Date(),
    );
    return {
      title: data.title,
      body: data.body,
      context: data.context,
      scorePublished: false,
      missing: missingDocumentFields(kind, data.context),
    };
  });
}

export async function issueAlumniDocument(
  db: GradmyDb,
  actor: string,
  alumniProfileId: string,
  kind: Kind,
  replaces?: string,
  details?: DocumentDetailsInput,
) {
  if (!isActiveDocumentKind(kind))
    throw new AdmissionError("This document format is unavailable.");
  return adminChange(db, actor, async (tx) => {
    const [prior] = replaces
      ? await tx
          .select()
          .from(issuedDocuments)
          .where(
            and(
              eq(issuedDocuments.id, replaces),
              eq(issuedDocuments.alumniProfileId, alumniProfileId),
              eq(issuedDocuments.kind, kind),
            ),
          )
      : [];
    if (replaces && !prior?.revokedAt)
      throw new AdmissionError(
        "Revoke the original document before reissuing it.",
      );
    const [active] = await tx
      .select()
      .from(issuedDocuments)
      .where(
        and(
          eq(issuedDocuments.alumniProfileId, alumniProfileId),
          eq(issuedDocuments.kind, kind),
          isNull(issuedDocuments.revokedAt),
        ),
      )
      .limit(1);
    if (active) {
      if (!replaces || active.replacedId === replaces) return active;
      throw new AdmissionError(
        "There is already a valid document of this type.",
      );
    }
    if (prior) {
      const [replacement] = await tx
        .select({ id: issuedDocuments.id })
        .from(issuedDocuments)
        .where(eq(issuedDocuments.replacedId, prior.id));
      if (replacement)
        throw new AdmissionError("This document has already been replaced.");
    }
    const now = new Date(),
      number = "GR-" + randomBytes(10).toString("hex").toUpperCase();
    const { profile, context, template, title, body } = await preparedAlumni(
      tx,
      alumniProfileId,
      kind,
      number,
      now,
      details,
    );
    const missing = missingDocumentFields(kind, context);
    if (missing.length > 0) {
      throw new AdmissionError(
        "Complete these pending details before issuing: " +
          missing.map((key) => fieldLabels[key] ?? key).join(", ") +
          ".",
      );
    }
    const objectKey =
      "issued/alumni/" + alumniProfileId + "/" + randomUUID() + ".pdf";
    const bytes = await renderDocument(
      title,
      body,
      context,
      kind === "certificate",
      { kind, customTemplate: Boolean(template) },
    ).catch((error) => {
      console.error(
        "Issued PDF rendering failed.",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw new AdmissionError("The PDF could not be prepared.");
    });
    await uploadIssuedPdf(objectKey, bytes);
    const [saved] = await tx
      .insert(issuedDocuments)
      .values({
        alumniProfileId,
        kind,
        number,
        objectKey,
        templateId: template?.id,
        replacedId: prior?.id,
        snapshot: { ...context, title, body },
        authorId: actor,
      })
      .returning();
    await tx.insert(notification).values({
      userId: profile.userId,
      title: defaultTitles[kind] + " issued",
      body: "Open Student Corner to download your document.",
    });
    await audit(
      tx,
      actor,
      prior ? "document.reissued" : "document.issued",
      "issued_document",
      saved.id,
    );
    return saved;
  });
}

export async function issueDocument(
  db: GradmyDb,
  actor: string,
  enrollmentId: string,
  kind: Kind,
  replaces?: string,
  details?: DocumentDetailsInput,
) {
  if (!isActiveDocumentKind(kind))
    throw new AdmissionError("This document format is unavailable.");
  return adminChange(db, actor, async (tx) => {
    const [prior] = replaces
      ? await tx
          .select()
          .from(issuedDocuments)
          .where(
            and(
              eq(issuedDocuments.id, replaces),
              eq(issuedDocuments.enrollmentId, enrollmentId),
              eq(issuedDocuments.kind, kind),
            ),
          )
      : [];
    if (replaces && !prior?.revokedAt)
      throw new AdmissionError(
        "Revoke the original document before reissuing it.",
      );
    const [active] = await tx
      .select()
      .from(issuedDocuments)
      .where(
        and(
          eq(issuedDocuments.enrollmentId, enrollmentId),
          eq(issuedDocuments.kind, kind),
          isNull(issuedDocuments.revokedAt),
        ),
      )
      .limit(1);
    if (active) {
      if (!replaces || active.replacedId === replaces) return active;
      throw new AdmissionError(
        "There is already a valid document of this type.",
      );
    }
    if (prior) {
      const [replacement] = await tx
        .select({ id: issuedDocuments.id })
        .from(issuedDocuments)
        .where(eq(issuedDocuments.replacedId, prior.id));
      if (replacement)
        throw new AdmissionError("This document has already been replaced.");
    }
    const now = new Date(),
      number = "GR-" + randomBytes(10).toString("hex").toUpperCase();
    const { record, context, template, decision, title, body } = await prepared(
      tx,
      enrollmentId,
      kind,
      number,
      now,
      details,
    );
    const missing = missingDocumentFields(kind, context);
    if (missing.length > 0) {
      throw new AdmissionError(
        "Complete these pending details before issuing: " +
          missing.map((key) => fieldLabels[key] ?? key).join(", ") +
          ".",
      );
    }
    const objectKey = "issued/" + enrollmentId + "/" + randomUUID() + ".pdf";
    const bytes = await renderDocument(
      title,
      body,
      context,
      kind === "certificate",
      { kind, customTemplate: Boolean(template) },
    ).catch((error) => {
      console.error(
        "Issued PDF rendering failed.",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw new AdmissionError("The PDF could not be prepared.");
    });
    await uploadIssuedPdf(objectKey, bytes);
    const [saved] = await tx
      .insert(issuedDocuments)
      .values({
        enrollmentId,
        kind,
        number,
        objectKey,
        templateId: template?.id,
        decisionId: decision?.id,
        replacedId: prior?.id,
        snapshot: { ...context, title, body },
        authorId: actor,
      })
      .returning();
    await tx.insert(notification).values({
      userId: record.profile.userId,
      title: defaultTitles[kind] + " issued",
      body: "Open Documents to view your signed download.",
    });
    await audit(
      tx,
      actor,
      prior ? "document.reissued" : "document.issued",
      "issued_document",
      saved.id,
    );
    return saved;
  });
}

export async function revokeDocument(
  db: GradmyDb,
  actor: string,
  id: string,
  reason: string,
) {
  return adminChange(db, actor, async (tx) => {
    const [row] = await tx
      .update(issuedDocuments)
      .set({
        revokedAt: new Date(),
        revokedBy: actor,
        revocationReason: reason,
      })
      .where(and(eq(issuedDocuments.id, id), isNull(issuedDocuments.revokedAt)))
      .returning();
    if (!row) return;
    await audit(tx, actor, "document.revoked", "issued_document", id);
    let recipientUserId: string | undefined;
    if (row.enrollmentId) {
      const { profile } = await enrollmentRecord(tx, row.enrollmentId);
      recipientUserId = profile.userId;
    } else if (row.alumniProfileId) {
      const [profile] = await tx
        .select({ userId: alumniProfiles.userId })
        .from(alumniProfiles)
        .where(eq(alumniProfiles.id, row.alumniProfileId))
        .limit(1);
      recipientUserId = profile?.userId;
    }
    if (recipientUserId) {
      await tx.insert(notification).values({
        userId: recipientUserId,
        title: defaultTitles[row.kind] + " revoked",
        body: "The document is recorded as revoked in your history.",
      });
    }
  });
}

export async function privateDocumentUrl(
  db: GradmyDb,
  actor: string,
  id: string,
  admin: boolean,
) {
  const [row] = await db
    .select({
      document: issuedDocuments,
      internUserId: internProfiles.userId,
      alumniUserId: alumniProfiles.userId,
    })
    .from(issuedDocuments)
    .leftJoin(enrollments, eq(enrollments.id, issuedDocuments.enrollmentId))
    .leftJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .leftJoin(
      alumniProfiles,
      eq(alumniProfiles.id, issuedDocuments.alumniProfileId),
    )
    .where(eq(issuedDocuments.id, id));
  const ownerId = row?.internUserId ?? row?.alumniUserId;
  if (
    !row ||
    !ownerId ||
    row.document.revokedAt ||
    !isActiveDocumentKind(row.document.kind) ||
    (!admin && ownerId !== actor)
  )
    throw new AdmissionError("Document unavailable.");
  if (admin && ownerId !== actor)
    await adminChange(db, actor, (tx) =>
      audit(tx, actor, "document.download_authorized", "issued_document", id),
    );
  const storage = connectObjectStorage();
  try {
    return await getSignedUrl(
      storage.client,
      new GetObjectCommand({
        Bucket: storage.buckets.documents,
        Key: row.document.objectKey,
        ResponseContentType: "application/octet-stream",
        ResponseContentDisposition:
          "attachment; filename=" + row.document.number + ".pdf",
      }),
      { expiresIn: 60 },
    );
  } finally {
    storage.client.destroy();
  }
}
