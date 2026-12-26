import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { PageHeader } from "@/components/page-header";
import { WorkspaceReportTable } from "@/components/workspace-report-table";
import { Button } from "@/components/ui/button";
import { roleTitles, staffRoles } from "@/modules/auth/roles";
import { requirePermission } from "@/modules/auth/server";
import { readSettings } from "@/modules/settings/service";
import { InvitationForm, StaffMutation } from "@/modules/staff/forms";

export const metadata: Metadata = { title: "Staff & access" };

export default async function Staff({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePermission("staff:manage");
  const [query, settings] = await Promise.all([searchParams, readSettings(getDb())]);
  const view = query.view === "invitations" ? "invitations" : "accounts";

  return <>
    <PageHeader title="Staff & access" description="Invite staff, review invitations, and manage account access." />
    <section className="surface grid gap-4 p-5 sm:p-6" aria-labelledby="invite-heading">
      <h2 className="text-xl font-semibold" id="invite-heading">Invite staff</h2>
      <InvitationForm />
    </section>
    <nav className="flex flex-wrap gap-2" aria-label="Staff records">
      <Button asChild variant={view === "accounts" ? "secondary" : "ghost"}>
        <Link href="/admin/staff" aria-current={view === "accounts" ? "page" : undefined}>Account directory</Link>
      </Button>
      <Button asChild variant={view === "invitations" ? "secondary" : "ghost"}>
        <Link href="/admin/staff?view=invitations" aria-current={view === "invitations" ? "page" : undefined}>Staff invitations</Link>
      </Button>
    </nav>
    {view === "invitations" ? <WorkspaceReportTable kind="invitations" actorId={actor.id} path="/admin/staff" query={query} view={view}
      timeZone={settings.timeZone} empty="Staff invitations will appear here." renderActions={invitation => (
        invitation.cells.status === "pending" ? <StaffMutation fields={{ intent: "revoke-invitation" }} id={invitation.id}
          label="Revoke invitation" confirmation="Revoke this staff invitation?" /> : null
      )} /> : <WorkspaceReportTable kind="accounts" actorId={actor.id} path="/admin/staff" query={query}
      empty="Accounts will appear after registration." renderActions={account => {
        const active = account.cells.status === "active";
        const grants = String(account.cells.roles).split(", ");
        return <div className="flex min-w-40 flex-wrap gap-2">
          {staffRoles.filter(role => grants.includes(role)).map(role => <StaffMutation key={role} fields={{ intent: "revoke-role", role }} id={account.id}
            label={`Remove ${roleTitles[role]}`} confirmation={`Remove the ${roleTitles[role]} role and revoke this account’s sessions?`} />)}
          <StaffMutation fields={{ intent: "change-status", status: active ? "suspended" : "active" }}
            id={account.id} label={active ? "Suspend account" : "Reactivate account"}
            confirmation={active ? "Suspend this account and revoke its sessions?" : "Reactivate this account?"} />
        </div>;
      }} />}
  </>;
}
