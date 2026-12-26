export type TableValue = string | number | null;
export type TableColumn = {
  key: string;
  label: string;
  status?: boolean;
  /** Comma-separated values render as neutral chips (e.g. roles). */ chips?: boolean;
};
export type TableRecord = {
  id: string;
  cells: Record<string, TableValue>;
  href?: string;
  sortValues?: Record<string, TableValue>;
};

export type TableSort = { key: string; direction: "asc" | "desc" };
export type ExportScope = "selected" | "filtered" | "all";
export type ExportFormat = "csv" | "xlsx" | "pdf" | "html";
export type ExportSource = {
  endpoint: string;
  query: string;
  filteredCount: number;
  totalCount: number;
};
export const maxExportRows = 5000;

export function csvField(value: TableValue) {
  if (typeof value === "number") return String(value);
  const content = value ?? "";
  const safe = /^[\s]*[=+\-@]|^[\t\r\n]/.test(content)
    ? "'" + content
    : content;
  return '"' + safe.replaceAll('"', '""') + '"';
}
