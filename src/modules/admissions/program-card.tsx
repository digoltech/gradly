import Link from "next/link";
import { ClockIcon } from "@phosphor-icons/react/dist/ssr/Clock";
import type { courses } from "@/db/schema";

type Course = typeof courses.$inferSelect;

/** Splits the free-text stack field ("Python, Django\nSQL") into short chip labels. */
export function stackList(stack: string) {
  return stack
    .split(/[,;|\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export function weeks(count: number) {
  return `${count} ${count === 1 ? "week" : "weeks"}`;
}

/** Public program card: the whole card is one link (via the title), duration and stack as chips. */
export function ProgramCard({
  course,
  headingLevel = 2,
}: {
  course: Course;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  const stack = stackList(course.stack);
  return (
    <article className="program-card">
      <p className="text-eyebrow text-primary">{course.category}</p>
      <Heading className="text-xl font-semibold leading-tight">
        <Link href={`/programs/${course.slug}`}>{course.title}</Link>
      </Heading>
      <p className="program-card-desc">{course.description}</p>
      <ul className="program-meta" aria-label="Program details">
        <li className="stack-chip" data-tone="blue">
          <ClockIcon size={14} weight="bold" aria-hidden="true" />
          {weeks(course.durationWeeks)}
        </li>
        {stack.slice(0, 4).map((item) => (
          <li key={item} className="stack-chip">
            {item}
          </li>
        ))}
        {stack.length > 4 && (
          <li className="stack-chip">+{stack.length - 4} more</li>
        )}
      </ul>
    </article>
  );
}
