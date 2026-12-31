import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CertificateIcon } from "@phosphor-icons/react/dist/ssr/Certificate";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { KanbanIcon } from "@phosphor-icons/react/dist/ssr/Kanban";
import { PublicHeader } from "@/components/public-header";
import { SignatureCard } from "@/components/signature-card";
import { Button } from "@/components/ui/button";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { ProgramCard } from "@/modules/admissions/program-card";

export const dynamic = "force-dynamic";

const steps = [
  {
    title: "Choose a program",
    description:
      "Compare tracks by duration and stack, or send us a question first.",
  },
  {
    title: "Apply in minutes",
    description:
      "Create an account, fill in five short steps and optionally attach your resume.",
  },
  {
    title: "Learn and build",
    description:
      "Daily lessons, assignments with mentor feedback and a team capstone.",
  },
  {
    title: "Graduate verified",
    description:
      "Attendance, scorecards and an issued certificate on completion.",
  },
] as const;

export default async function Home() {
  // Marketing page: if the catalogue can't be read, the rest of the page still renders with a link to /programs.
  const courses = await listPublishedCourses().catch(() => []);
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="public-main">
        <section className="public-hero" aria-labelledby="home-title">
          <div className="grid gap-6">
            <span className="stack-chip w-fit" data-tone="blue">
              Gradmy internship programs
            </span>
            <h1 id="home-title" className="public-hero-title">
              Learn. Build.
              <br />
              <span className="text-primary">Evolve.</span>
            </h1>
            <p className="max-w-lg text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              Explore internship programs, apply in minutes, and track your
              learning, projects and feedback from one Gradmy workspace.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild>
                <Link
                  href="/programs"
                  className="inline-flex items-center gap-2"
                >
                  Browse programs{" "}
                  <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
                </Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/application/status">Application status</Link>
              </Button>
            </div>
          </div>
          <div className="public-hero-bento" aria-label="What you get">
            <SignatureCard
              tone="blue"
              eyebrow="Structured learning"
              icon={BookOpenTextIcon}
              headingLevel={2}
              title="Week-by-week curriculum"
              meta="Lessons release on schedule and your progress is saved as you go."
            />
            <SignatureCard
              tone="orange"
              eyebrow="Assignments"
              icon={ClipboardTextIcon}
              value="Live"
              meta="Mentor feedback"
            />
            <SignatureCard
              tone="lime"
              eyebrow="Capstone"
              icon={KanbanIcon}
              value="Team"
              meta="Projects and demos"
            />
            <SignatureCard
              tone="carbon"
              eyebrow="Certificates"
              icon={CertificateIcon}
              className="col-span-2"
              title="Verified on completion"
              meta="Attendance, scorecards and recommendations in one record."
            />
          </div>
        </section>

        <section className="public-section" aria-labelledby="programs-title">
          <div className="public-section-head">
            <div className="grid gap-1">
              <p className="text-eyebrow text-primary">Programs</p>
              <h2 id="programs-title" className="public-section-title">
                Open for applications
              </h2>
            </div>
            <Button asChild variant="outline">
              <Link href="/programs">View all programs</Link>
            </Button>
          </div>
          {courses.length ? (
            <div className="program-grid" data-layout="featured">
              {courses.slice(0, 4).map((course) => (
                <ProgramCard key={course.id} course={course} headingLevel={3} />
              ))}
            </div>
          ) : (
            <p className="section-card text-sm text-muted-foreground">
              New batches are being planned. Contact us and we will tell you
              when applications open.
            </p>
          )}
        </section>

        <section className="public-section" aria-labelledby="how-title">
          <div className="grid gap-1">
            <p className="text-eyebrow text-primary">How it works</p>
            <h2 id="how-title" className="public-section-title">
              From first contact to certificate
            </h2>
          </div>
          <ol className="how-steps">
            {steps.map((step) => (
              <li key={step.title} className="how-step">
                <h3 className="text-base font-semibold">{step.title}</h3>
                <p className="text-sm leading-6 text-muted-foreground">
                  {step.description}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section className="public-cta" aria-labelledby="cta-title">
          <div className="grid gap-2">
            <h2 id="cta-title" className="public-section-title">
              Not sure which program fits?
            </h2>
            <p className="max-w-xl text-sm leading-6 text-white/85 sm:text-base">
              Tell us about your background and goals. Our team replies with the
              program that fits you best.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href="/inquiry"
              className="signature-action"
              data-style="lime"
            >
              Contact us
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
