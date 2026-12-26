"use client";

import { ArrowDownIcon as ArrowDown } from "@phosphor-icons/react/dist/ssr/ArrowDown";
import { ArrowsDownUpIcon as ArrowDownUp } from "@phosphor-icons/react/dist/ssr/ArrowsDownUp";
import { ArrowUpIcon as ArrowUp } from "@phosphor-icons/react/dist/ssr/ArrowUp";
import { DownloadSimpleIcon as Download } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/classes";
import type {
  ExportSource,
  TableColumn,
  TableRecord,
  TableSort,
} from "@/lib/table-data";
import { Button } from "./ui/button";
import { TableControls, TableSearch } from "./table-controls";
import { ExportDialog } from "./export-dialog";
import { StatusBadge } from "./status-badge";

const collator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});
const localPageSize = 15;
const show = (value: string | number | null | undefined) =>
  value == null || value === "" ? "—" : value;

export function DataTable({
  title,
  context,
  columns,
  rows,
  rowActions,
  selectionForm,
  controls,
  scopeFilters,
  searchControl,
  filterKeys = [],
  appliedFilters = [],
  server,
  empty = "No records yet.",
  bulkActions,
  mobileCards = false,
  selectable = true,
}: {
  title: string;
  context?: string;
  columns: TableColumn[];
  rows: TableRecord[];
  rowActions?: Record<string, ReactNode>;
  selectionForm?: { id: string; name: string };
  controls?: ReactNode;
  scopeFilters?: ReactNode;
  searchControl?: ReactNode;
  filterKeys?: string[];
  appliedFilters?: string[];
  server?: {
    path: string;
    sort: TableSort;
    page: number;
    pageSize: number;
    source: ExportSource;
  };
  empty?: string;
  /** Shown in the carbon bulk bar while rows are selected (kit p8). */
  bulkActions?: ReactNode;
  /** Render rows as stacked cards below 640px instead of a scrolling table. */
  mobileCards?: boolean;
  /** Read-only lists (management) hide row checkboxes. */
  selectable?: boolean;
}) {
  const heading = useId();
  const [search, setSearch] = useState("");
  const [facets, setFacets] = useState<Record<string, string>>({});
  const [localSort, setLocalSort] = useState<TableSort>();
  const [localPage, setLocalPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [exportOpen, setExportOpen] = useState(false);
  const sort = server?.sort ?? localSort;
  const usedFacets = Object.entries(facets).filter(([, value]) => value);
  const filters = server
    ? appliedFilters
    : [
        ...appliedFilters,
        ...(search.trim() ? [`Search “${search.trim()}”`] : []),
        ...usedFacets.map(
          ([key, value]) =>
            `${columns.find((column) => column.key === key)?.label}: ${value}`,
        ),
      ];
  const needle = search.trim().toLowerCase();
  const orderedRows =
    !server && sort
      ? rows.toSorted((a, b) => {
          const left = a.sortValues?.[sort.key] ?? a.cells[sort.key];
          const right = b.sortValues?.[sort.key] ?? b.cells[sort.key];
          const result =
            typeof left === "number" && typeof right === "number"
              ? left - right
              : collator.compare(String(left ?? ""), String(right ?? ""));
          return sort.direction === "asc" ? result : -result;
        })
      : rows;
  const filtered = server
    ? rows
    : orderedRows.filter(
        (row) =>
          (!needle ||
            columns.some((column) =>
              String(row.cells[column.key] ?? "")
                .toLowerCase()
                .includes(needle),
            )) &&
          usedFacets.every(
            ([key, value]) => String(row.cells[key] ?? "") === value,
          ),
      );
  const totalCount = server?.source.totalCount ?? rows.length;
  const matching = server?.source.filteredCount ?? filtered.length;
  const size = server?.pageSize ?? localPageSize;
  const pages = Math.max(1, Math.ceil(matching / size));
  const page = server?.page ?? Math.min(localPage, pages);
  const visible = server
    ? rows
    : filtered.slice((page - 1) * size, page * size);
  const selection = new Set(selected);
  const allVisible =
    visible.length > 0 && visible.every((row) => selection.has(row.id));
  const someVisible = visible.some((row) => selection.has(row.id));
  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  const togglePage = () =>
    setSelected((current) => {
      const next = new Set(current);
      visible.forEach((row) => {
        if (allVisible) next.delete(row.id);
        else next.add(row.id);
      });
      return [...next];
    });
  const hrefFor = (targetPage: number, nextSort = sort) => {
    const params = new URLSearchParams(server?.source.query);
    params.delete("page");
    if (targetPage > 1) params.set("page", String(targetPage));
    if (nextSort) {
      params.set("sort", nextSort.key);
      params.set("dir", nextSort.direction);
    }
    const query = params.toString();
    return query ? `${server?.path}?${query}` : (server?.path ?? "");
  };

  return (
    <section className="data-table" aria-labelledby={heading}>
      <div className="data-table-toolbar">
        <div className="min-w-0">
          <h2 id={heading} className="text-base font-semibold">
            {title}
          </h2>
          <p className="mt-1 text-xs text-muted-foreground" aria-live="polite">
            {matching.toLocaleString("en-IN")}{" "}
            {matching === 1 ? "record" : "records"}
            {matching !== totalCount
              ? ` of ${totalCount.toLocaleString("en-IN")}`
              : ""}
            {selected.length ? ` · ${selected.length} selected` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            disabled={!totalCount}
            aria-haspopup="dialog"
            onClick={() => setExportOpen(true)}
          >
            <Download size={16} aria-hidden="true" /> Download
          </Button>
        </div>
      </div>
      {selected.length > 0 && (
        <div
          className="data-table-bulk"
          role="region"
          aria-label="Bulk actions"
        >
          <span className="font-semibold">{selected.length} selected</span>
          <div className="flex flex-wrap items-center gap-2">
            {bulkActions}
            <Button
              variant="ghost"
              className="data-table-bulk-clear"
              onClick={() => setSelected([])}
            >
              Clear selection
            </Button>
          </div>
        </div>
      )}
      {controls}
      {!server && (
        <TableControls
          search={
            searchControl ?? (
              <TableSearch
                label={`Search ${title.toLowerCase()}`}
                value={search}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setLocalPage(1);
                }}
              />
            )
          }
        >
          {scopeFilters || filterKeys.length > 0 || needle ? (
            <>
              {scopeFilters}
              {filterKeys.map((key) => {
                const column = columns.find((item) => item.key === key);
                if (!column) return null;
                const options = [
                  ...new Set(
                    rows
                      .map((row) => String(row.cells[key] ?? ""))
                      .filter(Boolean),
                  ),
                ].sort(collator.compare);
                return (
                  <label key={key} className="table-filter-field">
                    <span>{column.label}</span>
                    <select
                      className="data-table-select"
                      aria-label={`Filter by ${column.label.toLowerCase()}`}
                      value={facets[key] ?? ""}
                      onChange={(event) => {
                        setFacets((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }));
                        setLocalPage(1);
                      }}
                    >
                      <option value="">All</option>
                      {options.map((value) => (
                        <option key={value} value={value}>
                          {value}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
              {(needle || usedFacets.length > 0) && (
                <Button
                  variant="ghost"
                  onClick={() => {
                    setSearch("");
                    setFacets({});
                    setLocalPage(1);
                  }}
                >
                  Clear filters
                </Button>
              )}
            </>
          ) : null}
        </TableControls>
      )}
      {filters.length > 0 && (
        <ul className="data-table-chips" aria-label="Applied filters">
          {filters.map((filter) => (
            <li key={filter}>{filter}</li>
          ))}
        </ul>
      )}
      <div
        className={cn(
          "data-table-scroll",
          mobileCards && "data-table-scroll-cards",
        )}
        data-selectable={selectable}
        tabIndex={0}
        role="region"
        aria-label={`${title} rows`}
      >
        <table
          className="w-full text-left text-sm"
          style={{ minWidth: columns.length * 144 + (rowActions ? 240 : 48) }}
        >
          <thead>
            <tr>
              {selectable && (
                <th scope="col" className="data-table-check">
                  <label>
                    <input
                      type="checkbox"
                      aria-label="Select all rows on this page"
                      checked={allVisible}
                      disabled={!visible.length}
                      ref={(element) => {
                        if (element)
                          element.indeterminate = someVisible && !allVisible;
                      }}
                      onChange={togglePage}
                    />
                  </label>
                </th>
              )}
              {columns.map((column) => {
                const direction =
                  sort?.key === column.key ? sort.direction : undefined;
                const nextSort: TableSort = {
                  key: column.key,
                  direction: direction === "asc" ? "desc" : "asc",
                };
                const Icon =
                  direction === "asc"
                    ? ArrowUp
                    : direction === "desc"
                      ? ArrowDown
                      : ArrowDownUp;
                const contents = (
                  <>
                    {column.label}
                    <Icon
                      size={14}
                      aria-hidden="true"
                      className={
                        direction ? "text-primary" : "text-muted-foreground"
                      }
                    />
                  </>
                );
                const label = `Sort by ${column.label} ${nextSort.direction === "asc" ? "ascending" : "descending"}`;
                return (
                  <th
                    key={column.key}
                    scope="col"
                    aria-sort={
                      direction === "asc"
                        ? "ascending"
                        : direction === "desc"
                          ? "descending"
                          : undefined
                    }
                  >
                    {server ? (
                      <Link
                        href={hrefFor(1, nextSort)}
                        scroll={false}
                        aria-label={label}
                        className="data-table-sort"
                      >
                        {contents}
                      </Link>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setLocalSort(nextSort);
                          setLocalPage(1);
                        }}
                        aria-label={label}
                        className="data-table-sort"
                      >
                        {contents}
                      </button>
                    )}
                  </th>
                );
              })}
              {rowActions && (
                <th scope="col" className="px-4">
                  Actions
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.id} data-selected={selection.has(row.id)}>
                {selectable && (
                  <td className="data-table-check">
                    <label>
                      <input
                        type="checkbox"
                        checked={selection.has(row.id)}
                        aria-label={`Select ${show(row.cells[columns[0].key])}`}
                        onChange={() => toggle(row.id)}
                      />
                    </label>
                  </td>
                )}
                {columns.map((column, index) => {
                  const value = show(row.cells[column.key]);
                  return (
                    <td
                      key={column.key}
                      data-label={column.label}
                      className={cn(
                        "data-table-cell",
                        index === 0 && "font-semibold",
                      )}
                    >
                      {index === 0 && row.href ? (
                        <Link
                          href={row.href}
                          className="text-primary hover:underline"
                        >
                          {value}
                        </Link>
                      ) : column.status && value !== "—" ? (
                        <StatusBadge status={String(value)} />
                      ) : column.chips && value !== "—" ? (
                        <span className="flex flex-wrap gap-1">
                          {String(value)
                            .split(", ")
                            .map((chip) => (
                              <StatusBadge
                                key={chip}
                                status={chip}
                                tone="inactive"
                              />
                            ))}
                        </span>
                      ) : (
                        value
                      )}
                    </td>
                  );
                })}
                {rowActions && (
                  <td className="data-table-cell">{rowActions[row.id]}</td>
                )}
              </tr>
            ))}
            {visible.length === 0 && (
              <tr>
                <td
                  colSpan={
                    columns.length +
                    Number(selectable) +
                    Number(Boolean(rowActions))
                  }
                  className="px-5 py-10 text-center text-muted-foreground"
                >
                  {filters.length
                    ? "No records match these filters."
                    : page > 1
                      ? "No records on this page."
                      : empty}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {(visible.length > 0 || page > 1) && (
        <div className="data-table-footer">
          <p className="text-xs text-muted-foreground">
            {visible.length
              ? `Showing ${(page - 1) * size + 1}–${(page - 1) * size + visible.length} of ${matching.toLocaleString("en-IN")}`
              : `Page ${page}`}
          </p>
          {pages > 1 || page > 1 ? (
            <nav
              className="flex items-center gap-2"
              aria-label={`${title} pagination`}
            >
              {server && page > 1 ? (
                <Button variant="outline" asChild>
                  <Link href={hrefFor(page - 1)} scroll={false}>
                    Previous
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={page <= 1}
                  onClick={() => setLocalPage(page - 1)}
                >
                  Previous
                </Button>
              )}
              {server && page < pages ? (
                <Button variant="outline" asChild>
                  <Link href={hrefFor(page + 1)} scroll={false}>
                    Next
                  </Link>
                </Button>
              ) : (
                <Button
                  variant="outline"
                  disabled={page >= pages}
                  onClick={() => setLocalPage(page + 1)}
                >
                  Next
                </Button>
              )}
            </nav>
          ) : null}
        </div>
      )}
      {selectionForm &&
        selected.map((id) => (
          <input
            key={id}
            type="hidden"
            form={selectionForm.id}
            name={selectionForm.name}
            value={id}
          />
        ))}
      {exportOpen && (
        <ExportDialog
          title={title}
          context={context}
          columns={columns}
          rows={orderedRows}
          filtered={filtered}
          visible={visible}
          filters={filters}
          selected={selected}
          onSelectionChange={setSelected}
          source={server?.source}
          onClose={() => setExportOpen(false)}
        />
      )}
    </section>
  );
}
