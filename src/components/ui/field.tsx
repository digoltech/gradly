import type { ComponentProps } from "react";
import { cn } from "@/lib/classes";

export const inputClass =
  "min-h-11 min-w-0 max-w-full w-full rounded-[var(--radius-control)] border border-input bg-card px-3 text-sm text-foreground placeholder:text-muted-foreground/75 transition-colors hover:border-foreground/30 focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring";

export function Field({
  label,
  hint,
  error,
  id,
  className,
  ...props
}: ComponentProps<"input"> & {
  label: string;
  hint?: string;
  error?: string;
  id: string;
}) {
  return (
    <div className="grid min-w-0 gap-1.5">
      <label className="text-sm font-semibold" htmlFor={id}>
        {label}
        {props.required && (
          <span aria-hidden="true" className="ml-0.5 text-destructive">
            *
          </span>
        )}
      </label>
      <input
        id={id}
        className={cn(inputClass, error && "border-destructive", className)}
        aria-invalid={Boolean(error)}
        aria-describedby={error || hint ? `${id}-detail` : undefined}
        {...props}
      />
      {error || hint ? (
        <p
          id={`${id}-detail`}
          className={cn(
            "text-xs",
            error ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {error ?? hint}
        </p>
      ) : null}
    </div>
  );
}
