import type { ReactNode } from "react";

/**
 * Route loading placeholders. Each shape mirrors the layout the page settles into,
 * so content does not jump when it arrives. Used by `loading.tsx` files; see
 * `src/app/dev/ui` for a preview.
 */

function Header({ actions = false }: { actions?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="skeleton h-3 w-28" />
        <div className="skeleton h-8 w-full max-w-64" />
        <div className="skeleton h-4 w-full max-w-96" />
      </div>
      {actions && <div className="skeleton h-10 w-32 rounded-lg" />}
    </div>
  );
}

function Busy({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-6"
      aria-busy="true"
      role="status"
      aria-label={label}
    >
      {children}
      <span className="sr-only">{label}</span>
    </div>
  );
}

/** Overview pages: greeting card, KPI row, two panels. */
export function DashboardSkeleton() {
  return (
    <Busy label="Loading overview">
      <div className="skeleton h-32 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="skeleton h-28 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div className="skeleton h-64 rounded-2xl" />
        <div className="skeleton h-64 rounded-2xl" />
      </div>
    </Busy>
  );
}

/** Tables and card lists: header, filter chips, rows. */
export function ListSkeleton() {
  return (
    <Busy label="Loading list">
      <Header actions />
      <div className="flex flex-wrap gap-2">
        {[20, 24, 16, 28].map((w) => (
          <div
            key={w}
            className="skeleton h-9 rounded-full"
            style={{ width: `${w * 4}px` }}
          />
        ))}
      </div>
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-4">
        <div className="skeleton h-10 w-full rounded-lg" />
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <div key={i} className="skeleton h-12 w-full rounded-lg" />
        ))}
      </div>
    </Busy>
  );
}

/** Record pages: header, main column, side panel. */
export function DetailSkeleton() {
  return (
    <Busy label="Loading details">
      <Header />
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <div className="skeleton h-56 rounded-2xl" />
          <div className="skeleton h-40 rounded-2xl" />
        </div>
        <div className="skeleton h-80 rounded-2xl" />
      </div>
    </Busy>
  );
}

/** Editors and settings: header, stacked form sections. */
export function FormSkeleton() {
  return (
    <Busy label="Loading form">
      <Header />
      {[0, 1].map((i) => (
        <div
          key={i}
          className="grid gap-4 rounded-2xl border border-border bg-card p-5 md:grid-cols-2"
        >
          <div className="skeleton h-5 w-40 md:col-span-2" />
          {[0, 1, 2, 3].map((j) => (
            <div key={j} className="skeleton h-11 rounded-lg" />
          ))}
        </div>
      ))}
    </Busy>
  );
}

/** Public and sign-in pages: one centred card. */
export function CardSkeleton() {
  return (
    <div
      className="mx-auto grid w-full max-w-md gap-4 p-6"
      aria-busy="true"
      role="status"
      aria-label="Loading page"
    >
      <div className="skeleton h-8 w-48" />
      <div className="skeleton h-64 rounded-2xl" />
      <span className="sr-only">Loading page</span>
    </div>
  );
}
