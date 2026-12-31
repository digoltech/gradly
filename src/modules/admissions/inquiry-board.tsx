import Link from "next/link";
import { StatusBadge } from "@/components/status-badge";
import { formatDay } from "@/lib/dates";
import { localDay } from "./rules";
import type { TableRecord } from "@/lib/table-data";

const label = (value: string) => value.replace(/^./, (x) => x.toUpperCase());

/**
 * Pipeline view of inquiries, one column per status (New → … → Closed).
 * Read-only by design: status changes happen on the inquiry page, which records a contact note and audit event.
 */
export function InquiryBoard({
  rows,
  statuses,
  truncated,
}: {
  rows: TableRecord[];
  statuses: readonly string[];
  truncated: boolean;
}) {
  const today = localDay();
  return (
    <section aria-label="Contact pipeline" className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Open a contact request to log follow-up and move it to the next stage.
        {truncated &&
          " Showing the 300 newest matches; narrow the filters to see older ones."}
      </p>
      <div className="kanban">
        {statuses.map((status) => {
          const items = rows.filter(
            (row) => String(row.cells.status).replaceAll(" ", "_") === status,
          );
          return (
            <section
              key={status}
              className="kanban-column"
              aria-labelledby={`kanban-${status}`}
            >
              <h2 id={`kanban-${status}`} className="kanban-head">
                <span>{label(status)}</span>
                <span className="kanban-count">{items.length}</span>
              </h2>
              {items.length ? (
                <ul className="grid gap-2">
                  {items.map((row) => {
                    const followUp =
                      typeof row.cells.followUp === "string" &&
                      row.cells.followUp
                        ? row.cells.followUp
                        : undefined;
                    const due =
                      followUp &&
                      followUp <= today &&
                      status !== "closed" &&
                      status !== "enrolled";
                    return (
                      <li key={row.id}>
                        <Link
                          href={`/admin/inquiries/${row.id}`}
                          className="kanban-card"
                          data-due={due || undefined}
                        >
                          <span className="truncate font-semibold">
                            {String(row.cells.name)}
                          </span>
                          <span className="truncate text-xs text-muted-foreground">
                            {label(String(row.cells.source ?? ""))} ·{" "}
                            {String(row.cells.created ?? "")}
                          </span>
                          {followUp && (
                            <span className="mt-1">
                              <StatusBadge
                                status={`${due ? (followUp < today ? "Overdue" : "Due today") : "Follow up"} · ${formatDay(followUp, { day: "numeric", month: "short" })}`}
                                tone={
                                  due
                                    ? followUp < today
                                      ? "error"
                                      : "warning"
                                    : "info"
                                }
                              />
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="kanban-empty">None</p>
              )}
            </section>
          );
        })}
      </div>
    </section>
  );
}
