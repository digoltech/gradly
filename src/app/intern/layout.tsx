import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { getIdentity } from "@/modules/auth/server";

export default async function InternLayout({
  children,
}: {
  children: ReactNode;
}) {
  const identity = await getIdentity();
  if (!identity) return children;
  return (
    <WorkspaceShell
      name={identity.name}
      email={identity.email}
      roles={identity.roles}
      intern
    >
      {children}
    </WorkspaceShell>
  );
}
