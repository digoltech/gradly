import type { ReactNode } from "react";
import { WorkspaceShell } from "@/components/workspace-shell";
import { requireIdentity } from "@/modules/auth/server";

export default async function WorkspaceLayout({
  children,
}: {
  children: ReactNode;
}) {
  const { name, email, roles } = await requireIdentity();
  return (
    <WorkspaceShell name={name} email={email} roles={roles}>
      {children}
    </WorkspaceShell>
  );
}
