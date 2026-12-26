import { eq } from "drizzle-orm";
import { z } from "zod";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import { auditEvent, organizationSettings } from "@/db/schema";
import { assertActiveAdmin, lockStaffChanges } from "@/modules/staff/service";

export const settingsSchema = z.object({
  name: z.string().trim().min(2, "Enter an organization name.").max(100),
  timeZone: z
    .string()
    .trim()
    .max(64)
    .refine((zone) => {
      try {
        new Intl.DateTimeFormat("en", { timeZone: zone });
        return Boolean(zone);
      } catch {
        return false;
      }
    }, "Enter a valid timezone such as Asia/Kolkata."),
});

export const defaultSettings = { name: "Gradmy", timeZone: "Asia/Kolkata" };

export async function readSettings(db: GradmyDb | GradmyTransaction) {
  const [record] = await db
    .select({
      name: organizationSettings.name,
      timeZone: organizationSettings.timeZone,
    })
    .from(organizationSettings)
    .where(eq(organizationSettings.id, 1));
  return record ?? defaultSettings;
}

export async function updateSettings(
  db: GradmyDb,
  actorId: string,
  data: z.infer<typeof settingsSchema>,
) {
  const settings = settingsSchema.parse(data);
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await assertActiveAdmin(tx, actorId);
    const [previous] = await tx
      .select({
        name: organizationSettings.name,
        timeZone: organizationSettings.timeZone,
      })
      .from(organizationSettings)
      .where(eq(organizationSettings.id, 1));
    const old = previous ?? defaultSettings;
    if (old.name === settings.name && old.timeZone === settings.timeZone)
      return;
    await tx
      .insert(organizationSettings)
      .values({ id: 1, ...settings })
      .onConflictDoUpdate({
        target: organizationSettings.id,
        set: { ...settings, updatedAt: new Date() },
      });
    await tx.insert(auditEvent).values({
      actorId,
      action: "settings.updated",
      targetType: "organization",
      targetId: "1",
      changes: {
        previousName: old.name,
        previousTimeZone: old.timeZone,
        ...settings,
      },
    });
  });
}
