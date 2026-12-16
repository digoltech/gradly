import Link from "next/link";

import { PublicHeader } from "@/components/public-header";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-12 sm:px-8 sm:py-20">
        <section className="grid items-stretch gap-6 md:grid-cols-[minmax(0,1.13fr)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center py-1 md:py-9">
            <h1 className="max-w-2xl text-[clamp(2.5rem,6vw,4rem)] font-bold leading-[0.99] tracking-tight">
              Learn. Build.<br /><span className="text-primary">Evolve.</span>
            </h1>
            <p className="mt-6 max-w-md text-base leading-7 text-muted-foreground">
              Explore internship programs, apply, and follow your application from your Gradly account.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Button asChild><Link href="/programs">Browse programs</Link></Button>
              <Button asChild variant="outline"><Link href="/application/status">Application status</Link></Button>
            </div>
          </div>
          <section aria-label="Internship activities" className="surface grid content-center divide-y divide-border px-6 sm:px-8">
            {[
              { title: "Learning", description: "Follow your course curriculum and track completed lessons" },
              { title: "Assignments", description: "Submit your work and read mentor feedback" },
              { title: "Projects", description: "Work with your team and track project milestones" },
            ].map(({ title, description }) => <div key={title} className="grid gap-2 py-6">
              <h2 className="text-xl font-semibold">{title}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{description}</p>
            </div>)}
          </section>
        </section>
      </main>
    </>
  );
}
