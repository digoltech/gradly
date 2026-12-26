import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { KanbanIcon } from "@phosphor-icons/react/dist/ssr/Kanban";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import { StackIcon } from "@phosphor-icons/react/dist/ssr/Stack";
import { PageHeader } from "@/components/page-header";
import { QuickLinks } from "@/components/quick-links";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import { getDb } from "@/db";
import { AssignedBatches } from "@/modules/admissions/enrollment-ui";
import { requireWorkspace } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Mentor workspace" };

export default async function Mentor() {
  const actor = await requireWorkspace("mentor");
  const db = getDb();
  // Consolidated single SQL round-trip for mentor queue stats.
  const counts = await db.execute<{ active: number; reviews: number; requests: number }>(sql`
    WITH mine AS (
      SELECT id FROM batches WHERE mentor_id = ${actor.id} AND status = 'active'
    )
    SELECT
      (SELECT count(*)::int FROM mine) AS active,
      (SELECT count(*)::int FROM assignment_allocations al
        INNER JOIN assignments a ON a.id = al.assignment_id
        WHERE a.batch_id IN (SELECT id FROM mine)
          AND al.status IN ('submitted', 'under_review')) AS reviews,
      (SELECT count(*)::int FROM attendance_requests ar
        INNER JOIN enrollments e ON e.id = ar.enrollment_id
        WHERE e.batch_id IN (SELECT id FROM mine)
          AND ar.status = 'pending') AS requests
  `);
  // Oldest submissions first: the mentor's actual review queue (kit p7).
  const queue = await db.execute<{ id: string; name: string; title: string; created_at: string; number: number; late: boolean }>(sql`
    SELECT at.id, p.name, a.title, at.created_at, at.number, at.late
    FROM assignment_attempts at
    JOIN assignment_allocations al ON al.id = at.allocation_id
    JOIN assignments a ON a.id = al.assignment_id
    JOIN batches b ON b.id = a.batch_id AND b.mentor_id = ${actor.id}
    JOIN enrollments e ON e.id = al.enrollment_id
    JOIN intern_profiles p ON p.id = e.profile_id
    LEFT JOIN assignment_reviews r ON r.attempt_id = at.id
    WHERE al.status IN ('submitted', 'under_review') AND r.published_at IS NULL
    ORDER BY at.created_at ASC LIMIT 6`);
  const row = counts.rows[0] ?? { active: 0, reviews: 0, requests: 0 };
  const active = Number(row.active);
  const reviews = Number(row.reviews);
  const requests = Number(row.requests);

  return <>
    <PageHeader eyebrow="Mentor workspace" title={`Hello, ${actor.name.split(" ")[0]}`}
      context={[reviews + requests > 0 ? `${reviews} to review · ${requests} attendance ${requests === 1 ? "request" : "requests"}` : "Nothing waiting for you"]}
      actions={<Button asChild><Link href="/mentor/reviews">Open review queue <ArrowRightIcon size={16} weight="bold" aria-hidden="true" /></Link></Button>} />

    <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Your queue">
      <StatTile value={active} label="Active batches" icon={StackIcon} />
      <StatTile value={reviews} label="Submissions to review" href="/mentor/reviews" icon={ListChecksIcon} highlight />
      <StatTile value={requests} label="Attendance requests" href="/mentor/attendance" icon={CalendarDotsIcon} />
    </section>

    <SectionCard title="Review next" description="Oldest submissions first" id="mentor-queue"
      action={<Link href="/mentor/reviews" className="text-sm font-semibold text-primary hover:underline">View all</Link>}>
      {queue.rows.length ? <ul className="priority-list">{queue.rows.map(item => <li key={item.id}>
        <Link href={`/mentor/reviews/${item.id}`} className="priority-item">
          <span className="flex min-w-0 items-center gap-3">
            <span className="workspace-avatar" aria-hidden="true">{item.name.split(/\s+/).map(part => part[0]).slice(0, 2).join("").toUpperCase()}</span>
            <span className="grid min-w-0"><span className="truncate font-semibold">{item.name}</span>
              <span className="truncate text-sm text-muted-foreground">{item.title} · Attempt {item.number} · {formatDate(new Date(item.created_at))}</span></span>
          </span>
          <StatusBadge status={item.late ? "late" : "submitted"} />
        </Link></li>)}</ul>
        : <p className="py-6 text-sm text-muted-foreground">You&apos;re all caught up. New submissions appear here.</p>}
    </SectionCard>
    <AssignedBatches />
    <SectionCard title="Shortcuts" description="Manage reviews, projects, and cohort updates." id="mentor-shortcuts">
      <QuickLinks links={[
        { href: "/mentor/reviews", label: "Assignment reviews", icon: ListChecksIcon },
        { href: "/mentor/attendance", label: "Attendance", icon: CalendarDotsIcon },
        { href: "/mentor/assignments", label: "Assignments", icon: ClipboardTextIcon },
        { href: "/mentor/projects", label: "Projects", icon: KanbanIcon },
        { href: "/mentor/performance", label: "Performance", icon: ChartLineUpIcon },
        { href: "/mentor/announcements", label: "Announcements", icon: MegaphoneIcon },
      ]} />
    </SectionCard>
  </>;
}
