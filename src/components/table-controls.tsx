import { MagnifyingGlassIcon } from "@phosphor-icons/react/dist/ssr/MagnifyingGlass";
import type { ComponentProps, ReactNode } from "react";

export function TableSearch({
  label = "Search records",
  ...props
}: ComponentProps<"input"> & { label?: string }) {
  return (
    <label className="data-table-search">
      <MagnifyingGlassIcon size={18} aria-hidden="true" className="shrink-0" />
      <span className="sr-only">{label}</span>
      <input type="search" placeholder="Search records…" {...props} />
    </label>
  );
}

export function TableControls({
  search,
  children,
}: {
  search?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="table-controls">
      {search && <div className="table-search-row">{search}</div>}
      {children && (
        <div
          className="table-filter-row"
          role="region"
          aria-label="Table filters"
          tabIndex={0}
        >
          {children}
        </div>
      )}
    </div>
  );
}
