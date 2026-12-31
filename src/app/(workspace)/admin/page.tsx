import type { Metadata } from "next";
import Link from "next/link";
import { sql } from "drizzle-orm";
import { ArrowRightIcon } from "@phosphor-icons/react/dist/ssr/ArrowRight";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CalendarDotsIcon } from "@phosphor-icons/react/dist/ssr/CalendarDots";
import { ChatCircleDotsIcon } from "@phosphor-icons/react/dist/ssr/ChatCircleDots";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { GearSixIcon } from "@phosphor-icons/react/dist/ssr/GearSix";
import { GraduationCapIcon } from "@phosphor-icons/react/dist/ssr/GraduationCap";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { StackIcon } from "@phosphor-icons/react/dist/ssr/Stack";
import { UserPlusIcon } from "@phosphor-icons/react/dist/ssr/UserPlus";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import { BarChart } from "@/components/charts";
import { PageHeader } from "@/components/page-header";
import { PriorityList } from "@/components/priority-list";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { QuickLinks } from "@/components/quick-links";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import { getDb } from "@/db";
import { requireWorkspace } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Admin workspace" };

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString("en-IN")} ${count === 1 ? one : many}`;

export default async function Admin() {
  const actor = await requireWorkspace("admin");
  const db = getDb();
  // Consolidated single SQL round-trip instead of 6 separate COUNT queries.
  const countsPromise = db.execute<{
    pending: number;
    new_inquiries: number;
    active_batches: number;
    interns: number;
    reviews: number;
    requests: number;
  }>(sql`
    SELECT
      (SELECT count(*)::int FROM applications WHERE status = 'pending') AS pending,
      (SELECT count(*)::int FROM inquiries WHERE status = 'new') AS new_inquiries,
      (SELECT count(*)::int FROM batches WHERE status = 'active') AS active_batches,
      (SELECT count(*)::int FROM intern_profiles) AS interns,
      (SELECT count(*)::int FROM assignment_allocations WHERE status IN ('submitted', 'under_review')) AS reviews,
      (SELECT count(*)::int FROM attendance_requests WHERE status = 'pending') AS requests
  `);
  const [counts, trend, latest] = await Promise.all([
    countsPromise,
    db.execute<{ month: string; label: string; total: number }>(sql`
      SELECT to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month,
        to_char(date_trunc('month', created_at AT TIME ZONE 'Asia/Kolkata'), 'Mon') AS label, count(*)::int AS total
      FROM applications WHERE status <> 'draft' AND created_at >= date_trunc('month', now()) - interval '5 months'
      GROUP BY 1, 2 ORDER BY 1`),
    db.execute<{
      id: string;
      name: string | null;
      course: string;
      created_at: string;
    }>(sql`
      SELECT a.id, coalesce(a.draft->>'name', u.name) AS name, c.title AS course, a.created_at
      FROM applications a JOIN courses c ON c.id = a.course_id JOIN users u ON u.id = a.user_id
      WHERE a.status = 'pending' ORDER BY a.created_at DESC LIMIT 5`),
  ]);
  const row = counts.rows[0] ?? {
    pending: 0,
    new_inquiries: 0,
    active_batches: 0,
    interns: 0,
    reviews: 0,
    requests: 0,
  };
  const pending = Number(row.pending);
  const newInquiries = Number(row.new_inquiries);
  const activeBatches = Number(row.active_batches);
  const interns = Number(row.interns);
  const reviews = Number(row.reviews);
  const requests = Number(row.requests);
  const actionCount = pending + reviews + requests + newInquiries;

  const queue = [
    {
      id: "applications",
      count: pending,
      title: plural(pending, "application to review", "applications to review"),
      meta: "Admissions",
      href: "/admin/applications?status=pending",
    },
    {
      id: "reviews",
      count: reviews,
      title: plural(
        reviews,
        "submission awaiting review",
        "submissions awaiting review",
      ),
      meta: "Assignments",
      href: "/admin/reviews",
    },
    {
      id: "requests",
      count: requests,
      title: plural(
        requests,
        "leave or correction request",
        "leave or correction requests",
      ),
      meta: "Attendance",
      href: "/admin/attendance",
    },
    {
      id: "inquiries",
      count: newInquiries,
      title: plural(
        newInquiries,
        "new contact request",
        "new contact requests",
      ),
      meta: "Admissions",
      href: "/admin/inquiries?status=new",
    },
  ]
    .filter((item) => item.count > 0)
    .map(({ count, ...item }) => ({
      ...item,
      status: count > 0 ? "pending" : undefined,
    }));

  const today = new Intl.DateTimeFormat("en-IN", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Kolkata",
  }).format(new Date());
  return (
    <>
      <PageHeader
        eyebrow="Admin workspace"
        title={`Welcome back, ${actor.name.split(" ")[0]}`}
        context={[
          today,
          actionCount > 0
            ? `${plural(actionCount, "item needs", "items need")} attention`
            : "Everything is up to date",
        ]}
        actions={
          <>
            <Button asChild variant="outline">
              <Link href="/admin/inquiries?status=new">Contacts</Link>
            </Button>
            <Button asChild>
              <Link href="/admin/applications?status=pending">
                Review applications{" "}
                <ArrowRightIcon size={16} weight="bold" aria-hidden="true" />
              </Link>
            </Button>
          </>
        }
      />

      <section
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
        aria-label="Internship activity"
      >
        <StatTile
          value={pending.toLocaleString("en-IN")}
          label="Pending applications"
          href="/admin/applications?status=pending"
          icon={UserPlusIcon}
          highlight
        />
        <StatTile
          value={newInquiries.toLocaleString("en-IN")}
          label="New contacts"
          href="/admin/inquiries?status=new"
          icon={ChatCircleDotsIcon}
        />
        <StatTile
          value={activeBatches.toLocaleString("en-IN")}
          label="Active batches"
          href="/admin/batches?status=active"
          icon={StackIcon}
        />
        <StatTile
          value={interns.toLocaleString("en-IN")}
          label="Interns"
          href="/admin/interns"
          icon={GraduationCapIcon}
        />
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-start">
        <SectionCard
          title="Applications received"
          description="Submitted applications per month, last 6 months"
          id="admin-trend"
        >
          <BarChart
            caption="Applications per month"
            data={trend.rows.map((item) => ({
              label: item.label,
              value: Number(item.total),
            }))}
          />
        </SectionCard>
        <SectionCard
          title="Latest applicants"
          description="Most recent applications awaiting a decision"
          id="admin-latest"
          action={
            <Link
              href="/admin/applications?status=pending"
              className="text-sm font-semibold text-primary hover:underline"
            >
              View all
            </Link>
          }
        >
          {latest.rows.length ? (
            <ul className="priority-list">
              {latest.rows.map((item) => (
                <li key={item.id}>
                  <Link
                    href={`/admin/applications/${item.id}`}
                    className="priority-item"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="workspace-avatar" aria-hidden="true">
                        {(item.name ?? "?")
                          .split(/\s+/)
                          .map((part) => part[0])
                          .slice(0, 2)
                          .join("")
                          .toUpperCase()}
                      </span>
                      <span className="grid min-w-0">
                        <span className="truncate font-semibold">
                          {item.name ?? "Applicant"}
                        </span>
                        <span className="truncate text-sm text-muted-foreground">
                          {item.course}
                        </span>
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatDate(new Date(item.created_at), "Asia/Kolkata")}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-sm text-muted-foreground">
              No applications are waiting.
            </p>
          )}
        </SectionCard>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] xl:items-start">
        <SectionCard
          title="Needs your attention"
          description="Prioritized actions waiting across your cohorts."
          id="admin-queue"
        >
          <PriorityList
            items={queue}
            empty="You're all caught up. Nothing is waiting for a decision."
          />
        </SectionCard>
        <SectionCard
          title="Shortcuts"
          description="Jump straight into core operations."
          id="admin-shortcuts"
        >
          <QuickLinks
            links={[
              {
                href: "/admin/courses",
                label: "Courses & curriculum",
                icon: BookOpenTextIcon,
              },
              {
                href: "/admin/assignments",
                label: "Assignments",
                icon: ClipboardTextIcon,
              },
              {
                href: "/admin/attendance",
                label: "Attendance",
                icon: CalendarDotsIcon,
              },
              {
                href: "/admin/staff",
                label: "Staff & access",
                icon: UsersThreeIcon,
              },
              { href: "/admin/settings", label: "Settings", icon: GearSixIcon },
              {
                href: "/admin/audit",
                label: "Audit log",
                icon: ShieldCheckIcon,
              },
            ]}
          />
        </SectionCard>
      </div>
    </>
  );
}
