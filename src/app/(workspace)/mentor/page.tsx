import type { Metadata } from "next";
import { and, eq, inArray, sql } from "drizzle-orm";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ChartLineUpIcon } from "@phosphor-icons/react/dist/ssr/ChartLineUp";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { KanbanIcon } from "@phosphor-icons/react/dist/ssr/Kanban";
import { ListChecksIcon } from "@phosphor-icons/react/dist/ssr/ListChecks";
import { MegaphoneIcon } from "@phosphor-icons/react/dist/ssr/Megaphone";
import { PageHeader } from "@/components/page-header";
import { QuickLinks } from "@/components/quick-links";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import { getDb } from "@/db";
import { allocations, assignments, attendanceRequests, batches, enrollments } from "@/db/schema";
import { AssignedBatches } from "@/modules/admissions/enrollment-ui";
import { requireWorkspace } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Mentor workspace" };

export default async function Mentor() {
  const actor = await requireWorkspace("mentor");
  const db = getDb();
  const mine = db.select({ id: batches.id }).from(batches).where(and(eq(batches.mentorId, actor.id), eq(batches.status, "active")));
  const [active, [reviews], [requests]] = await Promise.all([
    db.$count(batches, and(eq(batches.mentorId, actor.id), eq(batches.status, "active"))),
    db.select({ n: sql<number>`count(*)::int` }).from(allocations).innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
      .where(and(inArray(assignments.batchId, mine), inArray(allocations.status, ["submitted", "under_review"]))),
    db.select({ n: sql<number>`count(*)::int` }).from(attendanceRequests).innerJoin(enrollments, eq(enrollments.id, attendanceRequests.enrollmentId))
      .where(and(inArray(enrollments.batchId, mine), eq(attendanceRequests.status, "pending"))),
  ]);
  return <>
    <PageHeader title="Mentor workspace" description="Your batches, reviews and attendance requests." />
    <section className="grid grid-cols-1 gap-3 sm:grid-cols-3" aria-label="Your queue">
      <StatTile value={active} label="Active batches" />
      <StatTile value={reviews?.n ?? 0} label="Submissions to review" href="/mentor/reviews" />
      <StatTile value={requests?.n ?? 0} label="Attendance requests" href="/mentor/attendance" />
    </section>
    <AssignedBatches />
    <SectionCard title="Shortcuts" id="mentor-shortcuts">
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
