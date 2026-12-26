import Link from "next/link";
import type { ReactNode } from "react";

type IconType = React.ComponentType<{
  size?: number;
  weight?: "regular" | "duotone" | "bold";
  "aria-hidden"?: boolean | "true";
}>;
/** @deprecated Tones were off-palette; kept so older call sites compile. Only "blue" has an effect (highlight). */
export type StatTone = "blue" | "emerald" | "amber" | "violet";

/**
 * KPI card from kit pages 8/9: neutral card with a large tabular number.
 * Highlight at most one card per row (it turns brand blue).
 */
export function StatTile({
  value,
  label,
  href,
  hint,
  icon: Icon,
  highlight = false,
}: {
  value: ReactNode;
  label: string;
  href?: string;
  hint?: ReactNode;
  icon?: IconType;
  highlight?: boolean;
  tone?: StatTone;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <span className="stat-tile-label text-sm font-semibold text-muted-foreground">
          {label}
        </span>
        {Icon && (
          <span className="stat-tile-icon shrink-0" aria-hidden="true">
            <Icon size={18} aria-hidden="true" />
          </span>
        )}
      </div>
      <span className="stat-tile-value font-bold tabular-nums tracking-tight">
        {value}
      </span>
      {hint && (
        <span className="stat-tile-hint text-xs text-muted-foreground">
          {hint}
        </span>
      )}
    </>
  );
  return href ? (
    <Link href={href} className="stat-tile" data-highlight={highlight}>
      {body}
    </Link>
  ) : (
    <div className="stat-tile" data-highlight={highlight}>
      {body}
    </div>
  );
}

export const KpiCard = StatTile;
