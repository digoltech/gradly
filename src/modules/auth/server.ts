import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { roleGrant } from "@/db/schema";
import { createAuth } from "./config";
import {
  canAccessWorkspace,
  hasPermission,
  type Permission,
  type Workspace,
} from "./roles";

let auth: ReturnType<typeof createAuth> | undefined;

export function getAuth() {
  auth ??= createAuth(getDb());
  return auth;
}

export const getIdentity = cache(async () => {
  const requestHeaders = await headers();
  if (!requestHeaders.get("cookie")?.includes("better-auth.session_token="))
    return null;
  const result = await getAuth().api.getSession({ headers: requestHeaders });
  if (!result?.user || result.user.status !== "active") return null;
  const grants = await getDb()
    .select({ role: roleGrant.role })
    .from(roleGrant)
    .where(eq(roleGrant.userId, result.user.id));
  return {
    id: result.user.id,
    name: result.user.name,
    email: result.user.email,
    emailVerified: result.user.emailVerified,
    roles: grants.map(({ role }) => role),
  };
});

export type Identity = NonNullable<Awaited<ReturnType<typeof getIdentity>>>;

export async function requireIdentity(destination?: string) {
  const identity = await getIdentity();
  if (!identity)
    redirect(
      destination ? `/login?next=${encodeURIComponent(destination)}` : "/login",
    );
  if (!identity.emailVerified) redirect("/verify-email");
  return identity;
}

export async function requireWorkspace(workspace: Workspace) {
  const identity = await requireIdentity();
  if (!canAccessWorkspace(identity.roles, workspace))
    redirect("/access-denied");
  return identity;
}

export async function requirePermission(permission: Permission) {
  const identity = await requireIdentity();
  if (!hasPermission(identity.roles, permission)) redirect("/access-denied");
  return identity;
}
