import { randomBytes } from "node:crypto";
import { and, eq, gt, isNull, lte, or, sql } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  auditEvent,
  emailOutbox,
  notification,
  roleGrant,
  session,
  staffInvitation,
  user,
} from "@/db/schema";
import { digest } from "@/lib/crypto";
import { appOrigin, emailConfig } from "@/lib/env";
import {
  emailSchema,
  invitationPath,
  invitationTokenSchema,
} from "@/modules/auth/schemas";
import { roleTitles, type StaffRole } from "@/modules/auth/roles";
import { queueEmail } from "@/modules/notifications/outbox";

const invitationLifetime = 48 * 3_600_000;

export class StaffActionError extends Error {
  constructor(
    readonly code: "FORBIDDEN" | "NOT_FOUND" | "LAST_ADMIN" | "CONFLICT",
  ) {
    super(code);
  }
}

export async function lockStaffChanges(tx: GradmyTransaction) {
  // Serialize role and account changes, including one-time bootstrap.
  await tx.execute(sql`SELECT pg_advisory_xact_lock(50885124)`);
}

export async function assertActiveAdmin(
  tx: GradmyTransaction,
  actorId: string,
) {
  const [actor] = await tx
    .select({ id: user.id })
    .from(user)
    .innerJoin(
      roleGrant,
      and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "admin")),
    )
    .where(
      and(
        eq(user.id, actorId),
        eq(user.status, "active"),
        eq(user.emailVerified, true),
      ),
    )
    .limit(1);
  if (!actor) throw new StaffActionError("FORBIDDEN");
}

async function addInvitation(
  tx: GradmyTransaction,
  email: string,
  role: StaffRole,
  invitedBy: string | null,
) {
  const now = new Date();
  await tx
    .update(staffInvitation)
    .set({ status: "expired", decidedAt: now })
    .where(
      and(
        eq(staffInvitation.email, email),
        eq(staffInvitation.role, role),
        eq(staffInvitation.status, "pending"),
        lte(staffInvitation.expiresAt, now),
      ),
    );
  const [pending] = await tx
    .select({ id: staffInvitation.id })
    .from(staffInvitation)
    .where(
      and(
        eq(staffInvitation.email, email),
        eq(staffInvitation.role, role),
        eq(staffInvitation.status, "pending"),
        gt(staffInvitation.expiresAt, now),
      ),
    )
    .limit(1);
  if (pending) return pending.id;

  const [existing] = await tx
    .select({ id: user.id })
    .from(user)
    .innerJoin(
      roleGrant,
      and(eq(roleGrant.userId, user.id), eq(roleGrant.role, role)),
    )
    .where(eq(user.email, email))
    .limit(1);
  if (existing) throw new StaffActionError("CONFLICT");

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + invitationLifetime);
  const [invitation] = await tx
    .insert(staffInvitation)
    .values({
      email,
      role,
      invitedBy,
      expiresAt,
      tokenHash: digest(token),
    })
    .returning({ id: staffInvitation.id });
  await queueEmail(
    tx,
    "staff_invitation",
    {
      to: email,
      url: new URL(invitationPath(token), appOrigin()).href,
    },
    expiresAt,
    invitation.id,
  );
  await tx.insert(auditEvent).values({
    actorId: invitedBy,
    action: invitedBy ? "staff.invited" : "staff.bootstrap_invited",
    targetType: "staff_invitation",
    targetId: invitation.id,
    changes: { role },
  });
  return invitation.id;
}

export async function inviteStaff(
  db: GradmyDb,
  actorId: string,
  address: string,
  role: StaffRole,
) {
  emailConfig();
  const email = emailSchema.parse(address);
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await assertActiveAdmin(tx, actorId);
    return addInvitation(tx, email, role, actorId);
  });
}

export async function bootstrapAdmin(db: GradmyDb, address: string) {
  emailConfig();
  const email = emailSchema.parse(address);
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    const [admin] = await tx
      .select({ id: roleGrant.userId })
      .from(roleGrant)
      .where(eq(roleGrant.role, "admin"))
      .limit(1);
    if (admin) throw new StaffActionError("CONFLICT");
    const [otherInvitation] = await tx
      .select({ id: staffInvitation.id })
      .from(staffInvitation)
      .where(
        and(
          isNull(staffInvitation.invitedBy),
          eq(staffInvitation.role, "admin"),
          eq(staffInvitation.status, "pending"),
          gt(staffInvitation.expiresAt, new Date()),
          sql`${staffInvitation.email} <> ${email}`,
        ),
      )
      .limit(1);
    if (otherInvitation) throw new StaffActionError("CONFLICT");
    return addInvitation(tx, email, "admin", null);
  });
}

export async function findInvitation(
  db: GradmyDb,
  token: string,
  email: string,
) {
  if (!invitationTokenSchema.safeParse(token).success) return null;
  const [invitation] = await db
    .select({
      id: staffInvitation.id,
      role: staffInvitation.role,
      expiresAt: staffInvitation.expiresAt,
    })
    .from(staffInvitation)
    .where(
      and(
        eq(staffInvitation.tokenHash, digest(token)),
        eq(staffInvitation.email, email),
        eq(staffInvitation.status, "pending"),
        gt(staffInvitation.expiresAt, new Date()),
      ),
    )
    .limit(1);
  return invitation ?? null;
}

export async function acceptInvitation(
  db: GradmyDb,
  userId: string,
  token: string,
) {
  if (!invitationTokenSchema.safeParse(token).success)
    throw new StaffActionError("NOT_FOUND");
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    const [account] = await tx
      .select({ email: user.email })
      .from(user)
      .where(
        and(
          eq(user.id, userId),
          eq(user.status, "active"),
          eq(user.emailVerified, true),
        ),
      )
      .limit(1);
    if (!account) throw new StaffActionError("FORBIDDEN");

    const now = new Date();
    const [invitation] = await tx
      .update(staffInvitation)
      .set({
        status: "accepted",
        acceptedBy: userId,
        decidedAt: now,
      })
      .where(
        and(
          eq(staffInvitation.tokenHash, digest(token)),
          eq(staffInvitation.email, account.email),
          eq(staffInvitation.status, "pending"),
          gt(staffInvitation.expiresAt, now),
        ),
      )
      .returning();
    if (!invitation) {
      const [alreadyAccepted] = await tx
        .select({ id: staffInvitation.id })
        .from(staffInvitation)
        .where(
          and(
            eq(staffInvitation.tokenHash, digest(token)),
            eq(staffInvitation.acceptedBy, userId),
            eq(staffInvitation.status, "accepted"),
          ),
        )
        .limit(1);
      if (alreadyAccepted) return;
      throw new StaffActionError("NOT_FOUND");
    }

    await tx
      .insert(roleGrant)
      .values({
        userId,
        role: invitation.role,
        grantedBy: invitation.invitedBy,
      })
      .onConflictDoNothing();
    await tx.insert(auditEvent).values({
      actorId: userId,
      action: "staff.invitation_accepted",
      targetType: "staff_invitation",
      targetId: invitation.id,
      changes: { role: invitation.role },
    });
    await tx.insert(notification).values({
      userId,
      title: "Staff invitation accepted",
      body: `Your ${roleTitles[invitation.role]} workspace is ready.`,
    });
  });
}

export async function revokeInvitation(
  db: GradmyDb,
  actorId: string,
  invitationId: string,
) {
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await assertActiveAdmin(tx, actorId);
    const [invitation] = await tx
      .update(staffInvitation)
      .set({ status: "revoked", decidedAt: new Date() })
      .where(
        and(
          eq(staffInvitation.id, invitationId),
          eq(staffInvitation.status, "pending"),
        ),
      )
      .returning({ id: staffInvitation.id });
    if (!invitation) return;

    await tx
      .update(emailOutbox)
      .set({
        status: "failed",
        encryptedPayload: null,
        lastError: "INVITATION_REVOKED",
        leaseToken: null,
        leaseExpiresAt: null,
      })
      .where(
        and(
          eq(emailOutbox.relatedInvitationId, invitationId),
          or(
            eq(emailOutbox.status, "pending"),
            eq(emailOutbox.status, "processing"),
          ),
        ),
      );
    await tx.insert(auditEvent).values({
      actorId,
      action: "staff.invitation_revoked",
      targetType: "staff_invitation",
      targetId: invitationId,
    });
  });
}

async function protectLastAdmin(tx: GradmyTransaction, targetId: string) {
  const activeAdmins = await tx
    .select({ id: user.id })
    .from(user)
    .innerJoin(
      roleGrant,
      and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "admin")),
    )
    .where(eq(user.status, "active"))
    .limit(2);
  if (activeAdmins.length === 1 && activeAdmins[0].id === targetId) {
    throw new StaffActionError("LAST_ADMIN");
  }
}

export async function revokeStaffRole(
  db: GradmyDb,
  actorId: string,
  targetId: string,
  role: StaffRole,
) {
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await assertActiveAdmin(tx, actorId);
    if (role === "admin") await protectLastAdmin(tx, targetId);
    const revoked = await tx
      .delete(roleGrant)
      .where(and(eq(roleGrant.userId, targetId), eq(roleGrant.role, role)))
      .returning();
    if (!revoked.length) return;
    await tx.delete(session).where(eq(session.userId, targetId));
    await tx.insert(auditEvent).values({
      actorId,
      action: "staff.role_revoked",
      targetType: "user",
      targetId,
      changes: { role },
    });
  });
}

export async function setAccountStatus(
  db: GradmyDb,
  actorId: string,
  targetId: string,
  status: "active" | "suspended",
) {
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await assertActiveAdmin(tx, actorId);
    if (status === "suspended") await protectLastAdmin(tx, targetId);
    const [target] = await tx
      .select({ status: user.status })
      .from(user)
      .where(eq(user.id, targetId))
      .limit(1);
    if (!target) throw new StaffActionError("NOT_FOUND");
    if (target.status === status) return;
    await tx
      .update(user)
      .set({ status, updatedAt: new Date() })
      .where(eq(user.id, targetId));
    await tx.delete(session).where(eq(session.userId, targetId));
    await tx.insert(auditEvent).values({
      actorId,
      action: "account.status_changed",
      targetType: "user",
      targetId,
      changes: { previous: target.status, status },
    });
  });
}
