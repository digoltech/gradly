import type { Metadata } from "next";
import { getDb } from "@/db";
import { PageHeader } from "@/components/page-header";
import { WorkspaceReportTable } from "@/components/workspace-report-table";
import { requirePermission } from "@/modules/auth/server";
import { readSettings } from "@/modules/settings/service";

export const metadata: Metadata = { title: "Audit log" };

export default async function Audit({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requirePermission("audit:read");
  const [query, settings] = await Promise.all([searchParams, readSettings(getDb())]);
  return <>
    <PageHeader title="Audit log" description="Review staff access, downloads, and organization settings changes." />
    <WorkspaceReportTable kind="audit" actorId={actor.id} path="/admin/audit" query={query}
      empty="Recorded changes will appear here." timeZone={settings.timeZone} />
  </>;
}
