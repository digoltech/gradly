"use client";

import { DownloadSimpleIcon as Download } from "@phosphor-icons/react/dist/ssr/DownloadSimple";
import { FileHtmlIcon as FileCode2 } from "@phosphor-icons/react/dist/ssr/FileHtml";
import { FileXlsIcon as FileSpreadsheet } from "@phosphor-icons/react/dist/ssr/FileXls";
import { FileTextIcon as FileText } from "@phosphor-icons/react/dist/ssr/FileText";
import { TableIcon as Table2 } from "@phosphor-icons/react/dist/ssr/Table";
import { XIcon as X } from "@phosphor-icons/react/dist/ssr/X";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import {
  maxExportRows,
  type ExportFormat,
  type ExportScope,
  type ExportSource,
  type TableColumn,
  type TableRecord,
} from "@/lib/table-data";
import { Button } from "./ui/button";

const formats = [
  { key: "pdf", label: "PDF", icon: FileText },
  { key: "csv", label: "CSV", icon: Table2 },
  { key: "xlsx", label: "Excel", icon: FileSpreadsheet },
  { key: "html", label: "HTML", icon: FileCode2 },
] as const;

export function ExportDialog({
  title,
  context,
  columns,
  rows,
  filtered,
  visible,
  filters,
  selected,
  onSelectionChange,
  source,
  onClose,
}: {
  title: string;
  context?: string;
  columns: TableColumn[];
  rows: TableRecord[];
  filtered: TableRecord[];
  visible: TableRecord[];
  filters: string[];
  selected: string[];
  onSelectionChange: (ids: string[]) => void;
  source?: ExportSource;
  onClose: () => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const prefix = useId();
  const [scope, setScope] = useState<ExportScope>(
    selected.length ? "selected" : filters.length ? "filtered" : "all",
  );
  const [format, setFormat] = useState<ExportFormat>("csv");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const selection = new Set(selected);
  const candidates = source ? visible : filtered;
  const allCandidates =
    candidates.length > 0 && candidates.every((row) => selection.has(row.id));
  const scopes = [
    { key: "selected", label: "Selected rows", count: selected.length },
    {
      key: "filtered",
      label: "Filtered results",
      count: source?.filteredCount ?? filtered.length,
    },
    {
      key: "all",
      label: "All records",
      count: source?.totalCount ?? rows.length,
    },
  ] as const;
  const count = scopes.find((option) => option.key === scope)?.count ?? 0;
  const shownFilters = [
    ...(context ? [context] : []),
    ...(scope === "all" ? [] : filters),
  ];

  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);

  function changeSelection(ids: string[], checked: boolean) {
    const updated = new Set(selected);
    ids.forEach((id) => {
      if (checked) updated.add(id);
      else updated.delete(id);
    });
    onSelectionChange([...updated]);
    setScope("selected");
    setError("");
  }

  async function download() {
    setPending(true);
    setError("");
    try {
      let records: TableRecord[];
      if (source) {
        const response = await fetch(source.endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scope,
            query: source.query,
            ids: scope === "selected" ? selected : [],
            format,
          }),
        });
        if (!response.ok) throw new Error(await response.text());
        records = (await response.json()) as TableRecord[];
      } else {
        records =
          scope === "selected"
            ? rows.filter((row) => selection.has(row.id))
            : scope === "filtered"
              ? filtered
              : rows;
      }
      if (!records.length) throw new Error("There are no records to download.");
      if (records.length !== count)
        throw new Error("The records changed. Refresh the page and try again.");
      const { saveTable } = await import("@/lib/save-table");
      await saveTable({
        format,
        title,
        columns,
        rows: records,
        summary: `${records.length} records · ${scopes.find((item) => item.key === scope)?.label}`,
        filters: shownFilters,
      });
      dialog.current?.close();
      if (source) router.refresh();
    } catch (problem) {
      setError(
        problem instanceof Error
          ? problem.message
          : "Could not prepare the download. Try again.",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <dialog
      className="export-dialog"
      ref={dialog}
      aria-labelledby={heading}
      onClose={onClose}
      onCancel={(event) => {
        if (pending) event.preventDefault();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !pending)
          dialog.current?.close();
      }}
    >
      <div className="export-dialog-panel">
        <header className="flex items-start justify-between gap-4 border-b border-border p-5 sm:px-6">
          <div className="flex min-w-0 items-start gap-3">
            <div className="min-w-0 break-words">
              <h2 className="text-lg font-bold" id={heading}>
                Download data
              </h2>
              <p className="text-sm text-muted-foreground">
                {title}
                {context && ` · ${context}`}
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            className="w-11 shrink-0 px-0"
            aria-label="Close download"
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            <X size={19} aria-hidden="true" />
          </Button>
        </header>
        <div className="export-dialog-content">
          <fieldset disabled={pending} className="grid gap-2">
            <legend className="mb-2 text-sm font-semibold">
              Records to include
            </legend>
            {scopes.map((option) => (
              <label
                data-active={scope === option.key}
                className="export-scope"
                key={option.key}
              >
                <input
                  type="radio"
                  name={`${prefix}-scope`}
                  checked={scope === option.key}
                  onChange={() => {
                    setScope(option.key);
                    setError("");
                  }}
                />
                <span>{option.label}</span>
                <strong className="tabular-nums">
                  {option.count.toLocaleString("en-IN")}
                </strong>
              </label>
            ))}
          </fieldset>
          {filters.length > 0 && (
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted-foreground">
                {scope === "all" ? "Table filters" : "Applied filters"}
              </p>
              <ul className="data-table-chips !p-0" aria-label="Table filters">
                {filters.map((filter) => (
                  <li key={filter}>{filter}</li>
                ))}
              </ul>
            </div>
          )}
          {candidates.length > 0 && (
            <details className="export-row-picker">
              <summary className="cursor-pointer px-3 py-3 text-sm font-semibold">
                {source ? "Choose rows on this page" : "Choose rows"} ·{" "}
                {selected.length} selected
              </summary>
              <div className="export-row-list">
                <label>
                  <input
                    type="checkbox"
                    checked={allCandidates}
                    disabled={pending}
                    ref={(element) => {
                      if (element)
                        element.indeterminate =
                          !allCandidates &&
                          candidates.some((row) => selection.has(row.id));
                    }}
                    onChange={(event) =>
                      changeSelection(
                        candidates.map((row) => row.id),
                        event.target.checked,
                      )
                    }
                  />{" "}
                  Select all {source ? "on this page" : "matching rows"}
                </label>
                {candidates.map((row) => (
                  <label key={row.id}>
                    <input
                      type="checkbox"
                      checked={selection.has(row.id)}
                      disabled={pending}
                      onChange={(event) =>
                        changeSelection([row.id], event.target.checked)
                      }
                    />
                    <span className="min-w-0 truncate">
                      {row.cells[columns[0].key]}
                      {row.cells[columns[1]?.key]
                        ? ` · ${row.cells[columns[1].key]}`
                        : ""}
                    </span>
                  </label>
                ))}
              </div>
            </details>
          )}
          <fieldset disabled={pending}>
            <legend className="mb-2 text-sm font-semibold">File format</legend>
            <div className="grid grid-cols-2 gap-2 min-[440px]:grid-cols-4">
              {formats.map(({ key, label, icon: Icon }) => (
                <label
                  className="export-format"
                  data-active={format === key}
                  key={key}
                >
                  <input
                    className="sr-only"
                    type="radio"
                    name={`${prefix}-format`}
                    checked={format === key}
                    onChange={() => {
                      setFormat(key);
                      setError("");
                    }}
                  />
                  <Icon size={17} aria-hidden="true" />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {count > maxExportRows && (
            <p className="text-sm text-destructive">
              Choose a smaller selection or narrow your filters to download up
              to {maxExportRows.toLocaleString("en-IN")} records.
            </p>
          )}
          {error && (
            <p className="break-words text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-border p-5 sm:px-6">
          <p className="text-sm font-semibold" aria-live="polite">
            {count.toLocaleString("en-IN")} {count === 1 ? "record" : "records"}{" "}
            to download
          </p>
          <Button
            variant="secondary"
            disabled={!count || count > maxExportRows || pending}
            onClick={download}
          >
            <Download size={17} aria-hidden="true" />
            {pending
              ? "Preparing…"
              : `Download ${formats.find((option) => option.key === format)?.label}`}
          </Button>
        </footer>
      </div>
    </dialog>
  );
}
