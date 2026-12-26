import type { ReactNode } from "react";
import { PublicHeader } from "./public-header";

/**
 * Kit p1 split layout: brand panel on the left (hidden below 900px), one auth card on the right.
 * Pages that need the full width (application steps, status) mark any element with `data-auth-wide`.
 */
export function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="auth-shell">
        <aside className="split-panel" aria-label="About Gradmy">
          <span className="gradmy-hero-pill">Tech • Learn • Grow</span>
          <p className="split-panel-title">
            Learn.
            <br />
            Build.
            <br />
            Evolve.
          </p>
          <ul className="split-panel-list">
            <li>
              <span aria-hidden="true">01</span>
              <span>
                Apply to a program and follow your application from one place.
              </span>
            </li>
            <li>
              <span aria-hidden="true">02</span>
              <span>
                Learn daily with lessons, assignments and live mentor reviews.
              </span>
            </li>
            <li>
              <span aria-hidden="true">03</span>
              <span>
                Ship a capstone project and earn a verified certificate.
              </span>
            </li>
          </ul>
          <div className="split-panel-foot">
            <div>
              <strong>4</strong>Role workspaces
            </div>
            <div>
              <strong>Live</strong>Mentor reviews
            </div>
            <div>
              <strong>Verified</strong>Certificates
            </div>
          </div>
        </aside>
        <section className="auth-card">{children}</section>
      </main>
    </>
  );
}
