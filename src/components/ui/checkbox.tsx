import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/classes";

/**
 * Native checkbox with a 44px hit area and an optional description.
 * Stays a real <input type="checkbox"> so server actions read it unchanged (value "on" when checked).
 */
export function Checkbox({
  label,
  description,
  className,
  ...input
}: Omit<ComponentProps<"input">, "type"> & {
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label className={cn("checkbox-row", className)}>
      <input type="checkbox" className="checkbox-input" {...input} />
      <span className="grid min-w-0 gap-0.5">
        <span className="text-sm font-medium">{label}</span>
        {description && (
          <span className="text-xs text-muted-foreground">{description}</span>
        )}
      </span>
    </label>
  );
}

/** Group of checkboxes with a legend, e.g. "Interns to allocate". Scrolls when the list is long. */
export function CheckboxGroup({
  legend,
  hint,
  children,
  scroll = false,
  toolbar,
}: {
  legend: string;
  hint?: string;
  children: ReactNode;
  scroll?: boolean;
  /** Optional controls between the hint and the list, e.g. a name filter. */ toolbar?: ReactNode;
}) {
  return (
    <fieldset className="grid min-w-0 gap-1">
      <legend className="text-sm font-semibold">{legend}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {toolbar && <div className="mt-1">{toolbar}</div>}
      <div className={cn("mt-1 grid gap-0.5", scroll && "checkbox-scroll")}>
        {children}
      </div>
    </fieldset>
  );
}

/** Compact pill checkbox for short multi-select sets (weekdays, tags). */
export function ToggleChip({
  label,
  srLabel,
  ...input
}: Omit<ComponentProps<"input">, "type"> & {
  label: ReactNode;
  srLabel?: string;
}) {
  return (
    <label className="toggle-chip">
      <input type="checkbox" {...input} />
      <span>
        {label}
        {srLabel && <span className="sr-only">{srLabel}</span>}
      </span>
    </label>
  );
}
