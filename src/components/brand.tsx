import Link from "next/link";

/** Gradmy "G" mark drawn inline so it stays crisp and readable in light and dark themes (no white tile). */
export function BrandMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
      className="shrink-0"
    >
      <path
        d="M47.6 15.4A23 23 0 1 0 49 45.6"
        fill="none"
        stroke="var(--brand-logo-blue)"
        strokeWidth="9"
        strokeLinecap="butt"
      />
      <path d="M36 29h22v28h-8V37H36z" fill="var(--brand-emerald)" />
    </svg>
  );
}

export function Brand({
  href = "/",
  compact = false,
}: {
  href?: string;
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      aria-label="Gradmy home"
      className="inline-flex shrink-0 items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
    >
      <BrandMark size={compact ? 34 : 30} />
      {!compact && (
        <span className="brand-wordmark" aria-hidden="true">
          Gradmy<span>.</span>
        </span>
      )}
    </Link>
  );
}
