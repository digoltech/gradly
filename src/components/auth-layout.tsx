import type { ReactNode } from "react";
import { PublicHeader } from "./public-header";

export function AuthLayout({ children }: { children: ReactNode }) {
  return <><PublicHeader />
    <main id="main-content" className="mx-auto grid max-w-5xl items-stretch gap-6 px-4 py-8 sm:px-8 sm:py-14 md:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
      <div className="gradmy-hero hidden min-h-100 flex-col items-start justify-between p-10 md:flex">
        <span className="gradmy-hero-pill">Tech • Learn • Grow</span>
        <div className="grid gap-4">
          <p className="max-w-xs text-[clamp(2.25rem,4.5vw,3.75rem)] font-bold leading-[1.02] tracking-tight">
            Learn.<br />Build.<br />Evolve.
          </p>
          <p className="max-w-xs text-sm leading-6 text-white/85">
            One fast workspace for admissions, daily learning, assignments, capstone projects, and certificates.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-4 border-t border-white/20 pt-5 text-xs font-medium text-white/85 w-full">
          <div><p className="text-lg font-bold text-white">3+</p><p>Active Tracks</p></div>
          <div><p className="text-lg font-bold text-white">Live</p><p>Mentor Reviews</p></div>
          <div><p className="text-lg font-bold text-white">Verified</p><p>Certificates</p></div>
        </div>
      </div>
      <section className="section-card grid min-w-0 content-center gap-6 px-5 py-7 sm:px-8 sm:py-9">
        {children}
      </section>
    </main>
  </>;
}
