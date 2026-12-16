import Link from "next/link";
import type { ReactNode } from "react";

export function StatTile({ value, label, href, hint }: { value: ReactNode; label: string; href?: string; hint?: string }) {
  const body = <>
    <span className="stat-tile-value">{value}</span>
    <span className="text-sm font-medium text-muted-foreground">{label}</span>
    {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
  </>;
  return href ? <Link href={href} className="stat-tile">{body}</Link> : <div className="stat-tile">{body}</div>;
}
