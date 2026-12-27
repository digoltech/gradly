import { and, eq, exists, inArray, or } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  batches,
  enrollments,
  internProfiles,
  roleGrant,
  user,
} from "@/db/schema";
import { lockAdmissionsChange } from "@/modules/admissions/service";
import { AdmissionError } from "@/modules/admissions/rules";

export type DailyDb = GradmyDb | GradmyTransaction;
export const participating = ["upcoming", "active", "extended"] as const;

export async function ownedEnrollment(db: DailyDb, actor: string, id: string) {
  const [row] = await db
    .select({
      enrollment: enrollments,
      batch: batches,
      profile: internProfiles,
    })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(and(eq(enrollments.id, id), eq(internProfiles.userId, actor)));
  if (!row) throw new AdmissionError("Enrollment is unavailable.");
  return row;
}
export function batchManagementScope(
  db: DailyDb,
  actor: string,
  batchId: string,
) {
  return and(
    eq(batches.id, batchId),
    exists(
      db
        .select({ id: user.id })
        .from(roleGrant)
        .innerJoin(
          user,
          and(
            eq(user.id, actor),
            eq(user.status, "active"),
            eq(user.emailVerified, true),
          ),
        )
        .where(
          and(
            eq(roleGrant.userId, actor),
            inArray(roleGrant.role, ["admin", "mentor"]),
            or(
              eq(roleGrant.role, "admin"),
              and(eq(roleGrant.role, "mentor"), eq(batches.mentorId, actor)),
            ),
          ),
        ),
    ),
  );
}
export async function canManageBatch(
  db: DailyDb,
  actor: string,
  batchId: string,
) {
  const [row] = await db
    .select({ batch: batches })
    .from(batches)
    .where(batchManagementScope(db, actor, batchId))
    .limit(1);
  if (row) return row.batch;
  throw new AdmissionError("This batch is outside your staff access.");
}
export async function staffChange<T>(
  db: GradmyDb,
  actor: string,
  batchId: string,
  fn: (tx: GradmyTransaction, batch: typeof batches.$inferSelect) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await lockAdmissionsChange(tx);
    const batch = await canManageBatch(tx, actor, batchId);
    return fn(tx, batch);
  });
}
