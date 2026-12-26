import Link from "next/link";
import { cn } from "@/lib/classes";

export type ChipOption = {
  label: string;
  href: string;
  active?: boolean;
  count?: number;
};

/** URL-driven filter chips (kit p8 "All courses / Pending"). Active chip is carbon; each is a real link, so filters survive reloads. */
export function ChipFilter({
  options,
  label,
  className,
}: {
  options: ChipOption[];
  label: string;
  className?: string;
}) {
  return (
    <nav aria-label={label} className={cn("chip-filter", className)}>
      {options.map((option) => (
        <Link
          key={option.href}
          href={option.href}
          className="chip"
          aria-current={option.active ? "true" : undefined}
        >
          {option.label}
          {option.count !== undefined && (
            <span className="tabular-nums opacity-70">{option.count}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
