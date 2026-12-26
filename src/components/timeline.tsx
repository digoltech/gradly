import type { ReactNode } from "react";

export type TimelineItem = {
  id: string;
  time: string;
  title: ReactNode;
  meta?: ReactNode;
  tone?: "blue" | "orange" | "carbon" | "lime";
};

/** Time-ordered events (audit log, submission history). */
export function Timeline({
  items,
  empty = "Nothing has happened yet.",
}: {
  items: TimelineItem[];
  empty?: string;
}) {
  if (!items.length)
    return <p className="py-6 text-sm text-muted-foreground">{empty}</p>;
  return (
    <ol className="timeline">
      {items.map((item) => (
        <li key={item.id} data-tone={item.tone ?? "blue"}>
          <span className="text-xs text-muted-foreground tabular-nums">
            {item.time}
          </span>
          <span className="timeline-dot" aria-hidden="true" />
          <span className="grid min-w-0 gap-0.5 text-sm">
            <span>{item.title}</span>
            {item.meta && (
              <span className="text-xs text-muted-foreground">{item.meta}</span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
