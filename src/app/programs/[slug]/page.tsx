import Link from "next/link";
import { notFound } from "next/navigation";
import { CaretDownIcon } from "@phosphor-icons/react/dist/ssr/CaretDown";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { PublicHeader } from "@/components/public-header";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { formatDay } from "@/lib/dates";
import {
  getPublishedCurriculumOutline,
  listPublishedCourses,
} from "@/modules/admissions/catalog";
import { stackList, weeks } from "@/modules/admissions/program-card";

type OutlineLesson = NonNullable<
  Awaited<ReturnType<typeof getPublishedCurriculumOutline>>
>["lessons"][number];

function groupOutline(items: OutlineLesson[]) {
  const phases: {
    name: string | null;
    weeks: { week: number; heading: string; lessons: OutlineLesson[] }[];
  }[] = [];
  for (const item of items) {
    const match = item.module.match(/^(Phase\s+[^—]+?)\s+—\s+(Week\s+\d+:.+)$/);
    const phaseName = match ? match[1].trim() : null;
    const trimmedModule = item.module.trim();
    const weekHeading = match
      ? match[2].trim()
      : /^Week\s+\d+:/i.test(trimmedModule)
        ? trimmedModule
        : trimmedModule
          ? `Week ${item.week}: ${trimmedModule}`
          : `Week ${item.week}`;
    let phase = phases.find((entry) => entry.name === phaseName);
    if (!phase) {
      phase = { name: phaseName, weeks: [] };
      phases.push(phase);
    }
    let group = phase.weeks.find((entry) => entry.week === item.week);
    if (!group) {
      group = { week: item.week, heading: weekHeading, lessons: [] };
      phase.weeks.push(group);
    }
    group.lessons.push(item);
  }
  return phases;
}

function lessonLabel(lesson: OutlineLesson) {
  const marker = `· Day ${lesson.day}: `;
  const idx = lesson.title.indexOf(marker);
  if (idx !== -1) return lesson.title.slice(idx + marker.length).trim();
  return lesson.title;
}

function bulletLines(text: string) {
  const lines = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length > 1 && lines.every((line) => line.startsWith("- "))) {
    return lines.map((line) => line.slice(2).trim());
  }
  return null;
}

export default async function Program({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const [course] = await listPublishedCourses((await params).slug);
  if (!course) notFound();
  const curriculum = await getPublishedCurriculumOutline(course.id);
  const phases = curriculum ? groupOutline(curriculum.lessons) : [];
  const weekCount = phases.reduce((sum, phase) => sum + phase.weeks.length, 0);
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
              <SectionCard title="Tools & skills">
                <ul className="program-meta" aria-label="Tools and skills">
                  {stack.map((item) => (
                    <li key={item} className="stack-chip">
                      {item}
                    </li>
                  ))}
                </ul>
              </SectionCard>
            )}
            {sections.map(([label, value]) => {
              if (!value) return null;
              const bullets = bulletLines(value);
              return (
                <SectionCard key={label} title={label}>
                  {bullets ? (
                    <ul className="grid list-disc gap-1.5 pl-5 text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                      {bullets.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted-foreground sm:text-base sm:leading-7">
                      {value}
                    </p>
                  )}
                </SectionCard>
              );
            })}
            {curriculum && curriculum.lessons.length > 0 && (
              <SectionCard
                title="Curriculum"
                description={`Version ${curriculum.version} · ${weeks(weekCount)} · ${curriculum.lessons.length} lessons`}
              >
                <div className="grid gap-5">
                  {phases.map((phase, phaseIndex) => (
                    <div
                      key={phase.name ?? `phase-${phaseIndex}`}
                      className="grid gap-2"
                    >
                      {phase.name && (
                        <h3 className="text-eyebrow text-primary">
                          {phase.name}
                        </h3>
                      )}
                      <div className="grid gap-2">
                        {phase.weeks.map((week, weekIndex) => (
                          <details
                            key={`${phase.name ?? "p"}-${week.week}`}
                            open={phaseIndex === 0 && weekIndex === 0}
                            className="group rounded-xl border border-border bg-muted/40"
                          >
                            <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold sm:text-base">
                              <span className="min-w-0 break-words">
                                {week.heading}
                              </span>
                              <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-muted-foreground tabular-nums">
                                {week.lessons.length}{" "}
                                {week.lessons.length === 1 ? "day" : "days"}
                                <CaretDownIcon
                                  size={16}
                                  aria-hidden="true"
                                  className="transition-transform group-open:rotate-180"
                                />
                              </span>
                            </summary>
                            <ol className="grid gap-2 border-t border-border px-4 py-3 text-sm">
                              {week.lessons.map((lesson) => (
                                <li
                                  key={lesson.id}
                                  className="flex items-baseline gap-3"
                                >
                                  <span className="w-12 shrink-0 text-xs font-semibold text-muted-foreground tabular-nums">
                                    Day {lesson.day}
                                  </span>
                                  <span className="min-w-0 break-words text-foreground">
                                    {lessonLabel(lesson)}
                                  </span>
                                </li>
                              ))}
                            </ol>
                          </details>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </SectionCard>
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
