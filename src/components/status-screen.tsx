import type { ReactNode } from "react";

/** Full-page message for 404, errors and similar dead ends. One clear way out in `actions`. */
export function StatusScreen({
  code,
  title,
  description,
  actions,
  tone = "blue",
  headingLevel = 1,
}: {
  code?: string;
  title: string;
  description: string;
  actions?: ReactNode;
  tone?: "blue" | "orange";
  headingLevel?: 1 | 2;
}) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  return (
    <div className="status-screen-card">
      {code && (
        <p className="status-screen-code" data-tone={tone} aria-hidden="true">
          {code}
        </p>
      )}
      <div className="grid gap-2">
        <Heading className="text-page-title">{title}</Heading>
        <p className="max-w-prose text-sm leading-6 text-muted-foreground sm:text-base">
          {description}
        </p>
      </div>
      {actions && <div className="flex flex-wrap gap-2 pt-2">{actions}</div>}
    </div>
  );
}
