import Link from "next/link";
import type { ReactNode } from "react";
import { TableControls, TableSearch } from "./table-controls";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { pageNumber, pageSize } from "@/lib/pagination";
import type { TableRecord } from "@/lib/table-data";
import { Select, Text, options } from "@/modules/admissions/fields";
import {
  workspaceFilters,
  workspaceReportCount,
  workspaceReportRows,
  workspaceReports,
  workspaceSort,
  type WorkspaceReport,
} from "@/modules/workspace-reports";

const statuses: Partial<Record<WorkspaceReport, string[]>> = {
  accounts: ["active", "suspended"],
  invitations: ["pending", "accepted", "revoked", "expired"],
  notifications: ["unread", "read"],
};

export async function WorkspaceReportTable({
  kind,
  actorId,
  path,
  query,
  view,
  empty,
  timeZone,
  renderActions,
  chipColumns,
}: {
  kind: WorkspaceReport;
  actorId: string;
  path: string;
  query: Record<string, unknown>;
  view?: string;
  empty: string;
  timeZone?: string;
  renderActions?: (row: TableRecord) => ReactNode;
  /** Columns whose comma-separated values render as neutral chips, e.g. ["roles"]. */
  chipColumns?: string[];
}) {
  const db = getDb();
  const definition = workspaceReports[kind];
  const filters = workspaceFilters(kind, query);
  const sorting = workspaceSort(kind, query);
  const page = pageNumber(query.page);
  const params = new URLSearchParams(
    Object.entries(filters).flatMap(([key, value]) =>
      value ? [[key, value]] : [],
    ),
  );
  const activeFilters = [
    filters.q && `Search “${filters.q}”`,
    filters.status && `Status: ${filters.status}`,
    filters.type && `Target type: ${filters.type}`,
  ].filter((value): value is string => Boolean(value));
  const [totalCount, filteredCount, rows] = await Promise.all([
    workspaceReportCount(db, kind, actorId, workspaceFilters(kind, {})),
    activeFilters.length
      ? workspaceReportCount(db, kind, actorId, filters)
      : undefined,
    workspaceReportRows(
      db,
      kind,
      actorId,
      filters,
      sorting,
      pageSize,
      (page - 1) * pageSize,
      undefined,
      timeZone,
    ),
  ]);
  const key = params.toString();
  if (view) params.set("view", view);
  if (
    sorting.key !== definition.sort.key ||
    sorting.direction !== definition.sort.direction
  ) {
    params.set("sort", sorting.key);
    params.set("dir", sorting.direction);
  }

  return (
    <>
      <DataTable
        key={`${kind}-${key}`}
        title={definition.title}
        columns={
          chipColumns
            ? definition.columns.map((column) =>
                chipColumns.includes(column.key)
                  ? { ...column, chips: true }
                  : column,
              )
            : definition.columns
        }
        rows={rows}
        empty={empty}
        controls={
          <form
            key={params.toString()}
            method="get"
            action={path}
            className="table-controls-form"
          >
            {view && <input type="hidden" name="view" value={view} />}
            <input type="hidden" name="sort" value={sorting.key} />
            <input type="hidden" name="dir" value={sorting.direction} />
            <TableControls
              search={
                <TableSearch
                  name="q"
                  defaultValue={filters.q}
                  label={`Search ${definition.title.toLowerCase()}`}
                />
              }
            >
              {statuses[kind] && (
                <Select
                  name="status"
                  label="Status"
                  value={filters.status}
                  options={[
                    { value: "", label: "All" },
                    ...options(statuses[kind]),
                  ]}
                />
              )}
              {kind === "audit" && (
                <Text name="type" label="Target type" value={filters.type} />
              )}
              <Button type="submit" variant="secondary">
                Apply filters
              </Button>
              {activeFilters.length > 0 && (
                <Button asChild variant="ghost">
                  <Link href={view ? `${path}?view=${view}` : path}>
                    Clear filters
                  </Link>
                </Button>
              )}
            </TableControls>
          </form>
        }
        appliedFilters={activeFilters}
        rowActions={
          renderActions &&
          Object.fromEntries(rows.map((row) => [row.id, renderActions(row)]))
        }
        server={{
          path,
          page,
          pageSize,
          sort: sorting,
          source: {
            endpoint: `/api/workspace/export?report=${kind}`,
            query: params.toString(),
            totalCount,
            filteredCount: filteredCount ?? totalCount,
          },
        }}
      />
    </>
  );
}
