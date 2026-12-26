import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { internProfiles } from "@/db/schema";
import { redirect } from "next/navigation";
import { requireIdentity } from "@/modules/auth/server";
import { workspacePath } from "@/modules/auth/roles";

export default async function WorkspaceEntry() {
  const identity = await requireIdentity();
  if (!identity.roles.length) {
    const [profile] = await getDb()
      .select({ id: internProfiles.id })
      .from(internProfiles)
      .where(eq(internProfiles.userId, identity.id));
    if (profile) redirect("/intern");
  }
  redirect(workspacePath(identity.roles));
}
