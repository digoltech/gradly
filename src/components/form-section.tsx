import type { ReactNode } from "react";
import { cn } from "@/lib/classes";

/**
 * A titled block inside a long form (course, batch, assignment editors).
 * Title and description sit on the left at desktop width; fields flow in a two-column grid on the right.
 */
export function FormSection({
  title,
  description,
  children,
  columns = 2,
  className,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  columns?: 1 | 2;
  className?: string;
}) {
  // Layout follows the section's own width (container queries), so it also works in narrow editor panes.
  return (
    <section className={cn("form-section", className)}>
      <div className="form-section-grid">
        <div className="grid content-start gap-1">
          <h2 className="text-base font-semibold">{title}</h2>
          {description && (
            <p className="text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        <div className="form-section-fields" data-columns={columns}>
          {children}
        </div>
      </div>
    </section>
  );
}

/** Sticky footer for long editors so the save action stays reachable. Put the form's submit button(s) inside. */
export function SaveBar({
  children,
  note,
}: {
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="save-bar">
      {note ? (
        <p className="text-sm text-muted-foreground">{note}</p>
      ) : (
        <span />
      )}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
