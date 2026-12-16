import type { ReactNode } from "react";
import { PublicHeader } from "./public-header";

export function AuthLayout({ children }: { children: ReactNode }) {
  return <><PublicHeader />
    <main id="main-content" className="mx-auto grid max-w-5xl items-start gap-6 px-4 py-8 sm:px-8 sm:py-14 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
      <div className="brand-tile hidden min-h-100 flex-col justify-center bg-brand-blue text-white md:flex">
        <p className="max-w-xs text-[clamp(2.15rem,5vw,4.15rem)] font-semibold leading-[1.03] tracking-tight">Learn.<br />Build.<br />Evolve.</p>
      </div>
      <section className="surface grid min-w-0 gap-6 px-5 py-7 sm:px-8 sm:py-9">
        {children}
      </section>
    </main>
  </>;
}
