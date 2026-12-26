import type { Metadata } from "next";
import Link from "next/link";
import { getDb } from "@/db";
import { ChipFilter } from "@/components/chip-filter";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { Timeline, type TimelineItem } from "@/components/timeline";
import { Button } from "@/components/ui/button";
import { WorkspaceReportTable } from "@/components/workspace-report-table";
import { pageNumber, pageSize } from "@/lib/pagination";
import { requirePermission } from "@/modules/auth/server";
import { readSettings } from "@/modules/settings/service";
import {
  workspaceFilters,
  workspaceReportRows,
  workspaceReports,
  workspaceSort,
} from "@/modules/workspace-reports";

export const metadata: Metadata = { title: "Audit log" };

/** Action families. Each chip searches the existing `q` parameter, which matches the start of the recorded action key. */
const families = [
  { label: "All events", q: "" },
  { label: "Staff & access", q: "staff." },
  { label: "Accounts", q: "account." },
  { label: "Settings", q: "settings." },
  { label: "Applications", q: "application." },
  { label: "Completion", q: "completion." },
  { label: "Documents", q: "document." },
  { label: "Announcements", q: "announcement." },
  { label: "Downloads", q: "exported" },
];

const tone = (action: string): TimelineItem["tone"] =>
  /revoked|suspended|archived|rejected/i.test(action)
    ? "orange"
    : /staff|account|settings/i.test(action)
      ? "carbon"
      : "blue";

export default async function Audit({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const actor = await requirePermission("audit:read");
  const [query, settings] = await Promise.all([
    searchParams,
    readSettings(getDb()),
  ]);
  const timeline = query.view === "timeline";
  const filters = workspaceFilters("audit", query);
  const href = (changes: Record<string, string>) => {
    const params = new URLSearchParams(
      Object.entries({
        q: filters.q,
        type: filters.type,
        view: timeline ? "timeline" : "",
        ...changes,
      }).filter(([, value]) => value),
    );
    const search = params.toString();
    return search ? `/admin/audit?${search}` : "/admin/audit";
  };

  return (
    <>
      <PageHeader
        title="Audit log"
        description="Review staff access, downloads, and organization settings changes."
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChipFilter
          label="Event type"
          options={families.map((family) => ({
            label: family.label,
            href: href({ q: family.q, page: "" }),
            active: filters.q === family.q,
          }))}
        />
        <nav className="view-toggle" aria-label="Audit view">
          <Link
            href={href({ view: "" })}
            aria-current={timeline ? undefined : "page"}
          >
            Table
          </Link>
          <Link
            href={href({ view: "timeline" })}
            aria-current={timeline ? "page" : undefined}
          >
            Timeline
          </Link>
        </nav>
      </div>
      {timeline ? (
        <AuditTimeline
          actorId={actor.id}
          query={query}
          timeZone={settings.timeZone}
          href={href}
        />
      ) : (
        <WorkspaceReportTable
          kind="audit"
          actorId={actor.id}
          path="/admin/audit"
          query={query}
          empty="Recorded changes will appear here."
          timeZone={settings.timeZone}
        />
      )}
    </>
  );
}

async function AuditTimeline({
  actorId,
  query,
  timeZone,
  href,
}: {
  actorId: string;
  query: Record<string, string | undefined>;
  timeZone: string;
  href: (changes: Record<string, string>) => string;
}) {
  const page = pageNumber(query.page);
  const filters = workspaceFilters("audit", query);
  // Newest first, whatever table sort is in the URL: a timeline reads top-down in time.
  const sort = {
    ...workspaceSort("audit", {}),
    key: "created",
    direction: "desc" as const,
  };
  const rows = await workspaceReportRows(
    getDb(),
    "audit",
    actorId,
    filters,
    sort,
    pageSize + 1,
    (page - 1) * pageSize,
    undefined,
    timeZone,
  );
  const items: TimelineItem[] = rows.slice(0, pageSize).map((row) => {
    const action = String(row.cells.action ?? "");
    const changes = row.cells.changes ? String(row.cells.changes) : "";
    return {
      id: row.id,
      time: String(row.cells.created ?? ""),
      tone: tone(action),
      title: <span className="font-semibold">{action}</span>,
      meta: [
        `${row.cells.type ?? "record"} ${row.cells.target ?? ""}`.trim(),
        `by ${row.cells.actor ?? "System"}`,
        changes,
      ]
        .filter(Boolean)
        .join(" · "),
    };
  });
  const filtered = Boolean(filters.q || filters.type);
  return (
    <SectionCard
      title={workspaceReports.audit.title}
      description={
        filtered
          ? "Showing events that match the selected filter."
          : "Newest events first."
      }
    >
      <Timeline
        items={items}
        empty={
          filtered
            ? "No events match this filter."
            : "Recorded changes will appear here."
        }
      />
      {(page > 1 || rows.length > pageSize) && (
        <nav className="flex flex-wrap gap-2 pt-2" aria-label="Timeline pages">
          {page > 1 && (
            <Button asChild variant="secondary">
              <Link href={href({ page: String(page - 1) })}>Newer events</Link>
            </Button>
          )}
          {rows.length > pageSize && (
            <Button asChild variant="secondary">
              <Link href={href({ page: String(page + 1) })}>Older events</Link>
            </Button>
          )}
        </nav>
      )}
    </SectionCard>
  );
}
