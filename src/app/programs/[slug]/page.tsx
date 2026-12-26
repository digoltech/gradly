import Link from "next/link";
import { notFound } from "next/navigation";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { PublicHeader } from "@/components/public-header";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { formatDay } from "@/lib/dates";
import { listPublishedCourses } from "@/modules/admissions/catalog";
import { stackList, weeks } from "@/modules/admissions/program-card";

export default async function Program({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [course] = await listPublishedCourses((await params).slug);
  if (!course) notFound();
  const stack = stackList(course.stack);
  const sections = [
    ["Objectives", course.objectives],
    ["Prerequisites", course.prerequisites],
    ["Completion requirements", course.completionRules],
  ] as const;
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="public-main" data-density="compact">
        <div className="grid gap-3">
          <BackLink href="/programs">All programs</BackLink>
          <PageHeader
            eyebrow={course.category}
            title={course.title}
            context={[
              weeks(course.durationWeeks),
              stack.slice(0, 3).join(", ") || null,
            ]}
          />
        </div>
        <div className="program-layout">
          <div className="grid min-w-0 gap-4">
            <SectionCard title="About this program">
              <p className="whitespace-pre-wrap break-words text-sm leading-6 sm:text-base sm:leading-7">
                {course.description}
              </p>
            </SectionCard>
            {stack.length > 0 && (
              <SectionCard title="Technology stack">
                <ul className="program-meta" aria-label="Technology stack">
                  {stack.map((item) => (
                    <li key={item} className="stack-chip">
                      {item}
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}
            {sections.map(
              ([label, value]) =>
                value && (
                  <SectionCard key={label} title={label}>
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                      {value}
                    </p>
                  </SectionCard>
                ),
            )}
          </div>
          <SignatureCard
            tone="blue"
            eyebrow="Apply"
            title={course.title}
            className="program-apply"
            meta={
              course.closesOn
                ? `${weeks(course.durationWeeks)} · applications close ${formatDay(course.closesOn)}`
                : `${weeks(course.durationWeeks)} · applications open`
            }
          >
            <p className="text-sm text-white/85">
              Create an account, fill in your details step by step and save a
              draft any time.
            </p>
            <div className="grid gap-1 pt-2">
              <Link
                href={`/apply?course=${course.id}`}
                className="signature-action"
                data-style="lime"
              >
                Apply now
              </Link>
              <Link
                href="/inquiry"
                className="signature-action"
                data-style="link-white"
              >
                Ask a question first <span aria-hidden="true">›</span>
              </Link>
            </div>
          </SignatureCard>
        </div>
      </main>
    </>
  );
}
