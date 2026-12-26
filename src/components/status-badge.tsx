import { cn } from "@/lib/classes";

export type StatusTone =
  "success" | "warning" | "error" | "info" | "inactive" | "revision";

const tones: Record<StatusTone, string[]> = {
  success: [
    "active",
    "approved",
    "published",
    "present",
    "completed",
    "complete",
    "reviewed",
    "enrolled",
    "accepted",
    "clean",
    "passed",
    "issued",
    "acknowledged",
    "done",
    "resolved",
  ],
  warning: [
    "pending",
    "late",
    "overdue",
    "on hold",
    "due soon",
    "draft",
    "under review",
    "pending review",
    "submitted for review",
    "scheduled",
    "extended",
  ],
  error: [
    "rejected",
    "absent",
    "terminated",
    "suspended",
    "failed",
    "revoked",
    "blocked",
    "withdrawn",
    "cancelled",
  ],
  info: [
    "upcoming",
    "new",
    "submitted",
    "in progress",
    "available",
    "assigned",
    "today",
    "open",
    "leave",
    "contacted",
  ],
  revision: [
    "revision",
    "revision requested",
    "correction requested",
    "correction",
  ],
  inactive: [],
};

/** Maps a free-text status word to its semantic tone. Unknown words stay neutral. */
export function statusTone(status: string): StatusTone {
  const value = status.toLowerCase().replaceAll("_", " ").trim();
  for (const [tone, words] of Object.entries(tones) as [
    StatusTone,
    string[],
  ][]) {
    if (words.includes(value)) return tone;
  }
  return "inactive";
}

/** Status is always conveyed as text; colour only reinforces it. */
export function StatusBadge({
  status,
  tone,
  className,
}: {
  status: string;
  tone?: StatusTone;
  className?: string;
}) {
  const label = status.replaceAll("_", " ");
  return (
    <span
      data-tone={tone ?? statusTone(label)}
      className={cn("status-badge", className)}
    >
      {label}
    </span>
  );
}
