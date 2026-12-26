import { randomBytes, randomUUID } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { GradmyDb } from "@/db/runtime";
import {
  completionDecisions,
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
export const defaultTitles: Record<Kind, string> = {
  offer: "Internship offer",
  joining: "Joining letter",
  performance: "Performance report",
  completion: "Internship completion letter",
  recommendation: "Recommendation letter",
  certificate: "Certificate of completion",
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
] as const;
export const documentFields = fields.join(", ");
const fallback: Record<Kind, string> = {
  offer:
    "{{organization}} confirms an internship offer for {{name}} in {{course}} from {{startsOn}} to {{endsOn}}.",
  joining:
    "This letter confirms that {{name}} joined {{organization}} for the {{course}} internship, starting {{startsOn}}.",
  performance:
    "{{name}} completed evaluated work in {{course}} at {{organization}}. Published overall score: {{score}}.",
  completion:
    "{{organization}} confirms that {{name}} completed the {{course}} internship from {{startsOn}} to {{endsOn}}.",
  recommendation:
    "{{organization}} confirms that {{name}} completed {{course}}. Published overall score: {{score}}.",
  certificate:
    "This certifies that {{name}} completed the {{course}} internship at {{organization}} from {{startsOn}} to {{endsOn}}.",
};
const tags = /\{\{\s*([A-Za-z]+)\s*\}\}/g;
export function fillTemplate(value: string, context: Record<string, string>) {
  const cleaned = value.replace(tags, (_, key: string) => {
    if (!fields.some((field) => field === key))
      throw new AdmissionError("Use supported template placeholders only.");
    return context[key] ?? "";
  });
  return cleaned;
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
) {
  const [{ default: pdf }, { default: fonts }] = await Promise.all([
    import("pdfmake"),
    import("pdfmake/build/vfs_fonts"),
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
  return pdf
    .createPdf({
      info: { title, author: context.organization },
      pageSize: "A4",
      pageOrientation: certificate ? "landscape" : "portrait",
      pageMargins: certificate ? [65, 82, 65, 76] : [55, 62, 55, 50],
      defaultStyle: {
        font: "Roboto",
        fontSize: certificate ? 15 : 12,
        color: "#20263B",
        lineHeight: 1.22,
      },
      content: [
        {
          text: context.organization,
          fontSize: 16,
          bold: true,
          color: "#2646A8",
          alignment: certificate ? "center" : "left",
          margin: [0, 0, 0, 26],
        },
        {
          text: title,
          fontSize: certificate ? 33 : 25,
          bold: true,
          alignment: certificate ? "center" : "left",
          margin: [0, 0, 0, 16],
        },
        ...(certificate
          ? [
              {
                text: context.name,
                bold: true,
                fontSize: 24,
                alignment: "center" as const,
                margin: [0, 0, 0, 18] as [number, number, number, number],
              },
            ]
          : []),
        {
          text: body,
          alignment: certificate ? "center" : "left",
          margin: [0, 0, 0, 28],
        },
        {
          text: [
            { text: "Issued ", bold: true },
            context.issuedOn,
            "  •  ",
            { text: "Document ID ", bold: true },
            context.documentNumber,
          ],
          color: "#3F4C69",
          fontSize: 10,
          alignment: certificate ? "center" : "left",
        },
      ],
    })
    .getBuffer();
}

async function prepared(
  tx: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
  enrollmentId: string,
  kind: Kind,
  number: string,
  now: Date,
) {
  const record = await enrollmentRecord(tx, enrollmentId);
  const { profile, course, batch, enrollment } = record;
  const [config, template, decisionRows, scores] = await Promise.all([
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
  const context = {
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
  };
  return {
    record,
    template,
    decision,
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
    return { title: data.title, body: data.body, context: data.context };
  });
}
export async function issueDocument(
  db: GradmyDb,
  actor: string,
  enrollmentId: string,
  kind: Kind,
  replaces?: string,
) {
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
    );
    const objectKey = "issued/" + enrollmentId + "/" + randomUUID() + ".pdf";
    const bytes = await renderDocument(
      title,
      body,
      context,
      kind === "certificate",
    ).catch((error) => {
      console.error(
        "Issued PDF rendering failed.",
        error instanceof Error ? error.name : "UnknownError",
      );
      throw new AdmissionError("The PDF could not be prepared.");
    });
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
    const { profile } = await enrollmentRecord(tx, row.enrollmentId);
    await tx.insert(notification).values({
      userId: profile.userId,
      title: defaultTitles[row.kind] + " revoked",
      body: "The document is recorded as revoked in your history.",
    });
  });
}
export async function privateDocumentUrl(
  db: GradmyDb,
  actor: string,
  id: string,
  admin: boolean,
) {
  const [row] = await db
    .select({ document: issuedDocuments, userId: internProfiles.userId })
    .from(issuedDocuments)
    .innerJoin(enrollments, eq(enrollments.id, issuedDocuments.enrollmentId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(eq(issuedDocuments.id, id));
  if (!row || row.document.revokedAt || (!admin && row.userId !== actor))
    throw new AdmissionError("Document unavailable.");
  if (admin && row.userId !== actor)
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
