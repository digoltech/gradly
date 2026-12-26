import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNotNull, lte, or } from "drizzle-orm";
import { z } from "zod";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import { emailOutbox, type emailKind } from "@/db/schema";
import { decryptEmail, digest, encryptEmail } from "@/lib/crypto";
import { appOrigin, emailConfig } from "@/lib/env";

type Kind = (typeof emailKind.enumValues)[number];
const payloadSchema = z.object({ to: z.email(), url: z.url() });
type EmailPayload = z.infer<typeof payloadSchema>;

const messages: Record<Kind, { subject: string; instruction: string }> = {
  verify_email: {
    subject: "Verify your Gradmy email",
    instruction: "Verify your email to continue with Gradmy.",
  },
  reset_password: {
    subject: "Reset your Gradmy password",
    instruction: "Open this link to choose a new password.",
  },
  staff_invitation: {
    subject: "You’re invited to Gradmy",
    instruction:
      "Sign in or create an account with this email address to accept the invitation.",
  },
};

export async function queueEmail(
  db: GradmyDb | GradmyTransaction,
  kind: Kind,
  payload: EmailPayload,
  expiresAt: Date,
  relatedInvitationId?: string,
) {
  const data = payloadSchema.parse(payload);
  if (new URL(data.url).origin !== appOrigin())
    throw new Error("Email link origin is invalid.");
  const key = digest(JSON.stringify([kind, data.to, data.url]));
  await db
    .insert(emailOutbox)
    .values({
      kind,
      encryptedPayload: encryptEmail(JSON.stringify(data)),
      idempotencyKey: key,
      expiresAt,
      relatedInvitationId,
    })
    .onConflictDoNothing({ target: emailOutbox.idempotencyKey });
}

async function claimMessages(db: GradmyDb, limit: number, leaseToken: string) {
  const now = new Date();
  return db.transaction(async (tx) => {
    const available = or(
      and(eq(emailOutbox.status, "pending"), lte(emailOutbox.availableAt, now)),
      and(
        eq(emailOutbox.status, "processing"),
        lte(emailOutbox.leaseExpiresAt, now),
      ),
    );
    const expired = await tx
      .select({ id: emailOutbox.id })
      .from(emailOutbox)
      .where(and(available, lte(emailOutbox.expiresAt, now)))
      .orderBy(asc(emailOutbox.expiresAt), asc(emailOutbox.id))
      .limit(50)
      .for("update", { skipLocked: true });
    for (const { id } of expired) {
      await tx
        .update(emailOutbox)
        .set({
          status: "failed",
          lastError: "EXPIRED",
          encryptedPayload: null,
          leaseToken: null,
          leaseExpiresAt: null,
        })
        .where(eq(emailOutbox.id, id));
    }
    const rows = await tx
      .select()
      .from(emailOutbox)
      .where(
        and(
          available,
          gt(emailOutbox.expiresAt, now),
          isNotNull(emailOutbox.encryptedPayload),
        ),
      )
      .orderBy(asc(emailOutbox.availableAt), asc(emailOutbox.id))
      .limit(limit)
      .for("update", { skipLocked: true });
    for (const row of rows) {
      await tx
        .update(emailOutbox)
        .set({
          status: "processing",
          leaseToken,
          leaseExpiresAt: new Date(now.getTime() + 120_000),
          attempts: row.attempts + 1,
        })
        .where(eq(emailOutbox.id, row.id));
    }
    return rows;
  });
}

type SendResult =
  | { success: true; messageId: string }
  | { success: false; code: string; retry: boolean };

async function sendEmail(
  config: ReturnType<typeof emailConfig>,
  kind: Kind,
  { to, url }: EmailPayload,
  idempotencyKey: string,
): Promise<SendResult> {
  const message = messages[kind];
  try {
    const response = await fetch("https://reloop.sh/api/mail/v1/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": config.apiKey,
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        from: config.from,
        to,
        subject: message.subject,
        text: `${message.instruction}\n\n${url}\n\nIf you didn’t expect this email, you can ignore it.`,
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) {
      return {
        success: false,
        code: `HTTP_${response.status}`,
        retry:
          [408, 409, 429].includes(response.status) || response.status >= 500,
      };
    }
    const result = z
      .object({ success: z.literal(true), messageId: z.string().min(1) })
      .safeParse(await response.json());
    return result.success
      ? { success: true, messageId: result.data.messageId }
      : { success: false, code: "UNEXPECTED_RESPONSE", retry: true };
  } catch {
    return { success: false, code: "TRANSPORT_ERROR", retry: true };
  }
}

export async function deliverQueuedEmails(db: GradmyDb, maxMessages = 8) {
  const config = emailConfig();
  const leaseToken = randomUUID();
  const rows = await claimMessages(db, maxMessages, leaseToken);
  const outcomes = await Promise.all(
    rows.map(async (row) => {
      let result: SendResult;
      try {
        const data = payloadSchema.parse(
          JSON.parse(decryptEmail(row.encryptedPayload ?? "")),
        );
        result = await sendEmail(config, row.kind, data, row.idempotencyKey);
      } catch {
        result = { success: false, code: "INVALID_PAYLOAD", retry: false };
      }

      const owned = and(
        eq(emailOutbox.id, row.id),
        eq(emailOutbox.leaseToken, leaseToken),
      );
      if (result.success) {
        await db
          .update(emailOutbox)
          .set({
            status: "sent",
            sentAt: new Date(),
            providerMessageId: result.messageId,
            encryptedPayload: null,
            leaseToken: null,
            leaseExpiresAt: null,
            lastError: null,
          })
          .where(owned);
        return "sent";
      }

      const availableAt = new Date(Date.now() + 30_000 * 2 ** row.attempts);
      const retry =
        result.retry && row.attempts < 5 && availableAt < row.expiresAt;
      await db
        .update(emailOutbox)
        .set({
          status: retry ? "pending" : "failed",
          availableAt,
          lastError: result.code,
          encryptedPayload: retry ? row.encryptedPayload : null,
          leaseToken: null,
          leaseExpiresAt: null,
        })
        .where(owned);
      return retry ? "rescheduled" : "failed";
    }),
  );
  return {
    sent: outcomes.filter((result) => result === "sent").length,
    rescheduled: outcomes.filter((result) => result === "rescheduled").length,
    failed: outcomes.filter((result) => result === "failed").length,
  };
}
