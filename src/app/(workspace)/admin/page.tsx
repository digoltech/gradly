import type { Metadata } from "next";
import Link from "next/link";
import { eq, inArray } from "drizzle-orm";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { PageHeader } from "@/components/page-header";
import { PriorityList } from "@/components/priority-list";
import { QuickLinks } from "@/components/quick-links";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { allocations, applications, attendanceRequests, batches, inquiries, internProfiles } from "@/db/schema";
import { requireWorkspace } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Admin workspace" };

const plural = (count: number, one: string, many: string) => `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

export default async function Admin() {
  await requireWorkspace("admin");
  const db = getDb();
  const [pending, newInquiries, activeBatches, interns, reviews, requests] = await Promise.all([
    db.$count(applications, eq(applications.status, "pending")),
    db.$count(inquiries, eq(inquiries.status, "new")),
    db.$count(batches, eq(batches.status, "active")),
    db.$count(internProfiles),
    db.$count(allocations, inArray(allocations.status, ["submitted", "under_review"])),
    db.$count(attendanceRequests, eq(attendanceRequests.status, "pending")),
  ]);
  const queue = [
    { id: "applications", count: pending, title: plural(pending, "application to review", "applications to review"), meta: "Admissions", href: "/admin/applications?status=pending" },
    { id: "reviews", count: reviews, title: plural(reviews, "submission awaiting review", "submissions awaiting review"), meta: "Assignments", href: "/admin/reviews" },
    { id: "requests", count: requests, title: plural(requests, "leave or correction request", "leave or correction requests"), meta: "Attendance", href: "/admin/attendance" },
    { id: "inquiries", count: newInquiries, title: plural(newInquiries, "new inquiry", "new inquiries"), meta: "Admissions", href: "/admin/inquiries?status=new" },
  ].filter(item => item.count > 0).map(({ count, ...item }) => ({ ...item, status: count > 0 ? "pending" : undefined }));

  return <>
    <PageHeader title="Admin workspace" description="Admissions, programs and active batches at a glance."
      actions={<Button asChild><Link href="/admin/applications?status=pending">Review applications</Link></Button>} />
    <section className="grid grid-cols-2 gap-3 xl:grid-cols-4" aria-label="Internship activity">
      <StatTile value={pending.toLocaleString("en-IN")} label="Pending applications" href="/admin/applications?status=pending" />
      <StatTile value={newInquiries.toLocaleString("en-IN")} label="New inquiries" href="/admin/inquiries?status=new" />
      <StatTile value={activeBatches.toLocaleString("en-IN")} label="Active batches" href="/admin/batches?status=active" />
      <StatTile value={interns.toLocaleString("en-IN")} label="Interns" href="/admin/interns" />
    </section>
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-start">
      <SectionCard title="Needs your attention" id="admin-queue">
        <PriorityList items={queue} empty="You're all caught up. Nothing is waiting for a decision." />
      </SectionCard>
      <SectionCard title="Shortcuts" id="admin-shortcuts">
        <QuickLinks links={[
          { href: "/admin/courses", label: "Courses & curriculum", icon: BookOpenTextIcon },
          { href: "/admin/assignments", label: "Assignments", icon: ClipboardTextIcon },
          { href: "/admin/attendance", label: "Attendance", icon: CalendarDotsIcon },
          { href: "/admin/staff", label: "Staff & access", icon: UsersThreeIcon },
          { href: "/admin/settings", label: "Settings", icon: GearSixIcon },
          { href: "/admin/audit", label: "Audit log", icon: ShieldCheckIcon },
        ]} />
      </SectionCard>
    </div>
  </>;
}
