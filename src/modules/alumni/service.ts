import { and, eq, sql } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import { alumniProfiles, auditEvent, courses, user } from "@/db/schema";
import { AlumniError, alumniStep1Schema, alumniStep2Schema } from "./rules";
import type { z } from "zod";

async function assertVerifiedActiveUser(tx: GradmyTransaction, userId: string) {
  const [account] = await tx
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.id, userId),
        eq(user.status, "active"),
        eq(user.emailVerified, true),
      ),
    )
    .for("share");
  if (!account) throw new AlumniError("A verified active account is required.");
}

export async function saveAlumniStep1(
  db: GradmyDb,
  userId: string,
  input: z.infer<typeof alumniStep1Schema>,
) {
  const values = alumniStep1Schema.parse(input);
  return db.transaction(async (tx) => {
    await assertVerifiedActiveUser(tx, userId);
    const [existing] = await tx
      .select({ id: alumniProfiles.id, step: alumniProfiles.step })
      .from(alumniProfiles)
      .where(eq(alumniProfiles.userId, userId));
    const now = new Date();
    const [saved] = existing
      ? await tx
          .update(alumniProfiles)
          .set({
            name: values.name,
            phone: values.phone,
            step: Math.max(existing.step, 2),
            updatedAt: now,
          })
          .where(eq(alumniProfiles.id, existing.id))
          .returning({ id: alumniProfiles.id })
      : await tx
          .insert(alumniProfiles)
          .values({
            userId,
            name: values.name,
            phone: values.phone,
            step: 2,
            updatedAt: now,
          })
          .returning({ id: alumniProfiles.id });
    return saved.id;
  });
}

export async function saveAlumniStep2(
  db: GradmyDb,
  userId: string,
  input: z.infer<typeof alumniStep2Schema>,
) {
  const values = alumniStep2Schema.parse(input);
  return db.transaction(async (tx) => {
    await assertVerifiedActiveUser(tx, userId);
    const [existing] = await tx
      .select()
      .from(alumniProfiles)
      .where(eq(alumniProfiles.userId, userId));
    if (!existing)
      throw new AlumniError("Complete your personal details first.");
    const [matchedCourse] = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(sql`lower(${courses.title}) = lower(${values.program})`)
      .limit(1);
    const now = new Date();
    await tx
      .update(alumniProfiles)
      .set({
        program: values.program,
        courseId: matchedCourse?.id ?? null,
        batch: values.batch,
        internshipYear: values.internshipYear,
        college: values.college,
        degree: values.degree,
        step: 2,
        completedAt: existing.completedAt ?? now,
        updatedAt: now,
      })
      .where(eq(alumniProfiles.id, existing.id));
    await tx.insert(auditEvent).values({
      actorId: userId,
      action: existing.completedAt ? "alumni.updated" : "alumni.registered",
      targetType: "alumni_profile",
      targetId: existing.id,
      changes: { internshipYear: String(values.internshipYear) },
    });
    return existing.id;
  });
}
