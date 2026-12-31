import { and, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import { alumniProfiles, enrollments, internProfiles } from "@/db/schema";
import { redirect } from "next/navigation";
import { requireIdentity } from "@/modules/auth/server";
import { workspacePath } from "@/modules/auth/roles";
import { unresolvedStates } from "@/modules/admissions/rules";

export default async function WorkspaceEntry() {
  const identity = await requireIdentity();
  if (!identity.roles.length) {
    const db = getDb();
    const [profile] = await db
      .select({ id: internProfiles.id })
      .from(internProfiles)
      .where(eq(internProfiles.userId, identity.id));
    if (profile) {
      const states = await db
        .select({ state: enrollments.state })
        .from(enrollments)
        .where(eq(enrollments.profileId, profile.id));
      const hasOngoing = states.some((row) =>
        unresolvedStates.some((state) => state === row.state),
      );
      const hasCompleted = states.some((row) => row.state === "completed");
      if (hasCompleted && !hasOngoing) redirect("/alumni");
      redirect("/intern");
    }
    const [alumnus] = await db
      .select({ id: alumniProfiles.id })
      .from(alumniProfiles)
      .where(
        and(
          eq(alumniProfiles.userId, identity.id),
          inArray(alumniProfiles.step, [1, 2]),
        ),
      );
    if (alumnus) redirect("/alumni");
  }
  redirect(workspacePath(identity.roles));
}
