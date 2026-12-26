import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CertificateIcon } from "@phosphor-icons/react/dist/ssr/Certificate";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { KanbanIcon } from "@phosphor-icons/react/dist/ssr/Kanban";
import { PublicHeader } from "@/components/public-header";
import { Button } from "@/components/ui/button";

const pillars = [
  { title: "Structured Learning", description: "Follow week-by-week curricula, release schedules, and track completed lessons.", icon: BookOpenTextIcon, tone: "blue" },
  { title: "Hands-On Assignments", description: "Submit code, links, or files and iterate quickly on actionable mentor feedback.", icon: ClipboardTextIcon, tone: "emerald" },
  { title: "Team Capstones", description: "Collaborate with teammates, clear blockers, hit milestones, and demo live.", icon: KanbanIcon, tone: "amber" },
  { title: "Verified Growth", description: "Transparent attendance, scorecards, recommendations, and issued certificates.", icon: CertificateIcon, tone: "violet" },
] as const;

export default function Home() {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="mx-auto grid w-full max-w-6xl gap-10 px-4 py-10 sm:px-8 sm:py-16">
        <section className="grid items-stretch gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
          <div className="flex flex-col justify-center gap-6 py-2">
            <div className="w-fit rounded-xl bg-white/95 p-2 shadow-sm dark:bg-white/95">
              <Image src="/brand/logo-with-tagline.png" alt="Gradmy — Tech, Learn, Grow" width={210} height={73} priority className="h-auto w-[190px] sm:w-[220px]" />
            </div>
            <h1 className="max-w-2xl text-[clamp(2.5rem,5.8vw,4.15rem)] font-bold leading-[1.01] tracking-tight">
              Learn. Build.<br /><span className="text-primary">Evolve.</span>
            </h1>
            <p className="max-w-md text-base leading-7 text-muted-foreground">
              Explore internship programs, apply in minutes, and track your learning, projects, and feedback from one fast Gradmy workspace.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild><Link href="/programs" className="inline-flex items-center gap-2">Browse programs <ArrowRightIcon size={16} weight="bold" aria-hidden="true" /></Link></Button>
              <Button asChild variant="outline"><Link href="/application/status">Application status</Link></Button>
            </div>
          </div>
          <div className="gradmy-hero flex-col items-start justify-between gap-8 p-8 sm:p-10">
            <span className="gradmy-hero-pill">Gradmy Internship Portal</span>
            <div className="grid gap-3">
              <h2 className="text-2xl font-bold leading-tight sm:text-3xl">Everything from inquiry to alumni — in one place.</h2>
              <p className="text-sm leading-6 text-white/85">
                Built for interns, mentors, admins, and management teams who want clarity without spreadsheet clutter.
              </p>
            </div>
            <div className="grid w-full grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-white/12 p-3.5 backdrop-blur-sm">
                <p className="text-2xl font-bold">4</p>
                <p className="text-xs text-white/80">Role Workspaces</p>
              </div>
              <div className="rounded-xl bg-white/12 p-3.5 backdrop-blur-sm">
                <p className="text-2xl font-bold">100%</p>
                <p className="text-xs text-white/80">Tracked Progress</p>
              </div>
              <div className="col-span-2 rounded-xl bg-white/12 p-3.5 backdrop-blur-sm sm:col-span-1">
                <p className="text-2xl font-bold">Live</p>
                <p className="text-xs text-white/80">Mentor Feedback</p>
              </div>
            </div>
          </div>
        </section>

        <section aria-label="Platform capabilities" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {pillars.map(({ title, description, icon: Icon, tone }) => (
            <div key={title} className="landing-bento-card" data-tone={tone}>
              <span className="stat-tile-icon" aria-hidden="true">
                <Icon size={20} weight="duotone" aria-hidden="true" />
              </span>
              <h2 className="text-base font-semibold">{title}</h2>
              <p className="text-sm leading-6 text-muted-foreground">{description}</p>
            </div>
          ))}
        </section>
      </main>
    </>
  );
}
