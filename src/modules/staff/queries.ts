import { asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import type { GradmyDb } from "@/db/runtime";
import { emailOutbox, roleGrant, staffInvitation, user } from "@/db/schema";

export async function listAccounts(
  db: GradmyDb,
  query: string,
  offset: number,
  perPage: number,
) {
  const matches = query
    ? or(ilike(user.name, `%${query}%`), ilike(user.email, `%${query}%`))
    : undefined;
  const records = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      status: user.status,
      verified: user.emailVerified,
    })
    .from(user)
    .where(matches)
    .orderBy(asc(user.name), asc(user.id))
    .limit(perPage + 1)
    .offset(offset);
  const page = records.slice(0, perPage);
  if (!page.length) return { accounts: [], hasNext: false };
  const grants = await db
    .select({ userId: roleGrant.userId, role: roleGrant.role })
    .from(roleGrant)
    .where(
      inArray(
        roleGrant.userId,
        page.map(({ id }) => id),
      ),
    );
  return {
    accounts: page.map((record) => ({
      ...record,
      roles: grants
        .filter((grant) => grant.userId === record.id)
        .map(({ role }) => role),
    })),
    hasNext: records.length > perPage,
  };
}

export async function listInvitations(db: GradmyDb) {
  return db
    .select({
      id: staffInvitation.id,
      email: staffInvitation.email,
      role: staffInvitation.role,
      status: sql<typeof staffInvitation.$inferSelect.status>`case
      when ${staffInvitation.status} = 'pending' and ${staffInvitation.expiresAt} <= now() then 'expired'
      else ${staffInvitation.status} end`,
      createdAt: staffInvitation.createdAt,
      expiresAt: staffInvitation.expiresAt,
      delivery: emailOutbox.status,
    })
    .from(staffInvitation)
    .leftJoin(
      emailOutbox,
      eq(emailOutbox.relatedInvitationId, staffInvitation.id),
    )
    .orderBy(desc(staffInvitation.createdAt), desc(staffInvitation.id))
    .limit(25);
}
