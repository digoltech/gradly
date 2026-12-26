import { CalendarCheckIcon } from "@phosphor-icons/react/dist/ssr/CalendarCheck";
import { UsersThreeIcon } from "@phosphor-icons/react/dist/ssr/UsersThree";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Brand } from "@/components/brand";
import { BarChart, BarList } from "@/components/charts";
import { ChipFilter } from "@/components/chip-filter";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { DataTable } from "@/components/data-table";
import { DetailSheet } from "@/components/detail-sheet";
import { EmptyState } from "@/components/empty-state";
import { FileDrop } from "@/components/file-drop";
import { KeyValueList } from "@/components/key-value-list";
import { PageHeader } from "@/components/page-header";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { StatTile } from "@/components/stat-tile";
import { StatusBadge } from "@/components/status-badge";
import { Stepper } from "@/components/stepper";
import { ThemeToggle } from "@/components/theme";
import { Timeline } from "@/components/timeline";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export const metadata: Metadata = { title: "UI kit", robots: { index: false } };

const rows = [
  { id: "1", cells: { name: "Aarav Patel", course: "Full-stack Web", status: "pending", score: 86 } },
  { id: "2", cells: { name: "Diya Sharma", course: "Data Analytics", status: "approved", score: 91 } },
  { id: "3", cells: { name: "Kabir Mehta", course: "UI/UX Design", status: "rejected", score: 64 } },
  { id: "4", cells: { name: "Isha Reddy", course: "Full-stack Web", status: "revision", score: 72 } },
];
const columns = [
  { key: "name", label: "Applicant" },
  { key: "course", label: "Course" },
  { key: "status", label: "Status", status: true },
  { key: "score", label: "Score" },
];

/** Dev-only kitchen sink: every Phase 1 primitive on one page, for visual review in light and dark. */
export default function UiKit() {
  if (process.env.NODE_ENV === "production") notFound();
  return <main id="main-content" className="mx-auto grid max-w-6xl gap-10 px-4 py-10 sm:px-8">
    <div className="flex items-center justify-between gap-4"><Brand /><ThemeToggle /></div>
    <PageHeader eyebrow="Design system" title="Gradmy UI kit" context={["Phase 1", "Foundation"]}
      description="Shared primitives restyled to the Gradly reference kit." actions={<Button>Primary action</Button>} />

    <SectionCard title="Buttons" id="buttons">
      <div className="flex flex-wrap gap-2">
        <Button>Primary</Button><Button variant="secondary">Secondary</Button><Button variant="outline">Outline</Button>
        <Button variant="ghost">Ghost</Button><Button variant="carbon">Carbon</Button><Button variant="lime">Lime</Button>
        <Button variant="orange">Orange</Button><Button variant="danger">Destructive</Button><Button disabled>Disabled</Button>
      </div>
    </SectionCard>

    <SectionCard title="Status badges and chips" id="status">
      <div className="flex flex-wrap gap-2">
        {["approved", "pending", "rejected", "submitted", "revision", "draft", "present", "late", "absent", "archived"].map(s => <StatusBadge key={s} status={s} />)}
      </div>
      <ChipFilter label="Status filter" options={[
        { label: "All", href: "/dev/ui", active: true, count: 128 },
        { label: "Pending", href: "/dev/ui?status=pending", count: 24 },
        { label: "Approved", href: "/dev/ui?status=approved", count: 96 },
        { label: "Rejected", href: "/dev/ui?status=rejected", count: 8 },
      ]} />
    </SectionCard>

    <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="KPI cards">
      <StatTile label="Total interns" value="1,284" hint="+12% vs last month" icon={UsersThreeIcon} highlight />
      <StatTile label="Pending applications" value="24" hint="8 waiting over 3 days" href="/dev/ui" />
      <StatTile label="Attendance today" value="92%" icon={CalendarCheckIcon} />
      <StatTile label="Completion rate" value="78%" />
    </section>

    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" aria-label="Signature cards">
      <SignatureCard tone="blue" eyebrow="Current lesson" title="React state and effects" meta="Module 4 · 25 min" progress={{ value: 6, max: 10, label: "Module progress" }} action={{ href: "/dev/ui", label: "Continue" }} />
      <SignatureCard tone="lime" eyebrow="Today" title="You're checked in" meta="09:12 · On time" />
      <SignatureCard tone="orange" eyebrow="Due tomorrow" title="Landing page build" meta="Assignment 3" action={{ href: "/dev/ui", label: "Open" }} />
      <SignatureCard tone="carbon" eyebrow="Project" value="64%" meta="Portfolio site" action={{ href: "/dev/ui", label: "Open workspace" }} />
    </section>

    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Enrollment trend" description="Bar chart (kit p9)" id="bars">
        <BarChart caption="Monthly enrollments" data={[{ label: "Jul", value: 82 }, { label: "Aug", value: 96 }, { label: "Sep", value: 120 }, { label: "Oct", value: 104 }, { label: "Nov", value: 138 }, { label: "Dec", value: 152 }]} />
      </SectionCard>
      <SectionCard title="Course performance" description="Bar list" id="barlist">
        <BarList label="Average score by course" data={[{ label: "Full-stack Web", value: 84 }, { label: "Data Analytics", value: 79 }, { label: "UI/UX Design", value: 88 }]} />
      </SectionCard>
    </div>

    <DataTable title="Applications" columns={columns} rows={rows} filterKeys={["course", "status"]} mobileCards
      bulkActions={<><Button variant="lime">Approve</Button><Button variant="ghost" className="text-white hover:bg-white/10">Reject</Button></>} />

    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Forms" id="forms">
        <Stepper steps={["Personal", "Education", "Course", "Documents", "Review"]} current={1} />
        <Field id="kit-name" label="Full name" placeholder="Aarav Patel" />
        <Field id="kit-email" label="Email" hint="We'll send updates here." placeholder="name@example.com" />
        <Field id="kit-phone" label="Phone" error="Enter a 10-digit number." defaultValue="98765" />
        <FileDrop id="kit-file" hint="PDF, DOCX or ZIP up to 20 MB" />
      </SectionCard>
      <SectionCard title="Dialogs, sheets and lists" id="overlays">
        <form id="kit-confirm" action="/dev/ui" />
        <div className="flex flex-wrap gap-2">
          <ConfirmDialog trigger="Approve application" formId="kit-confirm" title="Approve this application?"
            description="Aarav Patel will be enrolled in Full-stack Web, Batch 07, and receive a welcome email." confirmLabel="Approve and enroll" />
          <ConfirmDialog trigger="Reject" triggerVariant="outline" confirmVariant="danger" formId="kit-confirm" title="Reject this application?"
            description="The applicant is notified. This can't be undone." confirmLabel="Reject" />
          <DetailSheet trigger="Open intern sheet" title="Diya Sharma" triggerClassName="inline-flex min-h-11 items-center rounded-[var(--radius-control)] border border-border px-4 text-sm font-semibold">
            <KeyValueList items={[{ label: "Course", value: "Data Analytics" }, { label: "Batch", value: "B-07" }, { label: "Attendance", value: "96%" }]} />
            <ProgressBar value={7} max={10} label="Course progress" />
          </DetailSheet>
        </div>
        <Timeline items={[
          { id: "a", time: "Today 10:42", title: "Application approved", meta: "by Admin" },
          { id: "b", time: "Today 09:15", title: "Documents uploaded", tone: "lime" },
          { id: "c", time: "Yesterday", title: "Correction requested", tone: "orange" },
        ]} />
        <EmptyState title="No submissions yet" description="When interns submit work it shows up here." action={<Button variant="outline">Refresh</Button>} />
      </SectionCard>
    </div>
  </main>;
}
