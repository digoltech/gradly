import Link from "next/link";
import { asc, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { batches, courses } from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { TableControls, TableSearch } from "@/components/table-controls";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { pageNumber, pageSize } from "@/lib/pagination";
import { requireWorkspace } from "@/modules/auth/server";
import { Select, Text } from "@/modules/admissions/fields";
import { FileTextIcon } from "@phosphor-icons/react/dist/ssr/FileText";
import { BarChart } from "@/components/charts";
import { ChipFilter } from "@/components/chip-filter";
import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { QuickLinks } from "@/components/quick-links";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import {
  allowedReport,
  managementMetrics,
  managementTrends,
  reportColumns,
  reportCount,
  reportFilters,
  reportLabel,
  reportRows,
  reports,
  reportSort,
  type Report,
  type Viewer,
} from "./reports";

const all = { value: "", label: "All" };

async function FiltersForm({
  viewer,
  query,
  path,
  kind,
}: {
  viewer: Viewer;
  query: Record<string, unknown>;
  path: string;
  kind?: Report;
}) {
  const db = getDb(),
    filters = reportFilters(query);
  const [courseList, batchList] = await Promise.all([
    db
      .select({ id: courses.id, label: courses.title })
      .from(courses)
      .orderBy(asc(courses.title))
      .limit(300),
    db
      .select({ id: batches.id, label: batches.label })
      .from(batches)
      .where(
        viewer.role === "mentor" ? eq(batches.mentorId, viewer.id) : undefined,
      )
      .orderBy(asc(batches.label))
      .limit(300),
  ]);
  return (
    <form method="get" action={path} className="table-controls-form">
      <TableControls
        search={
          kind ? (
            <TableSearch
              name="q"
              defaultValue={filters.q}
              label={`Search ${reportLabel[kind].toLowerCase()}`}
            />
          ) : undefined
        }
      >
        {kind && (
          <Select
            name="kind"
            label="Report"
            value={kind}
            options={reports.options
              .filter((item) => allowedReport(viewer, item))
              .map((item) => ({ value: item, label: reportLabel[item] }))}
          />
        )}
        <Select
          name="course"
          label="Course"
          value={filters.course}
          options={[
            all,
            ...courseList.map((x) => ({ value: x.id, label: x.label })),
          ]}
        />
        <Select
          name="batch"
          label="Batch"
          value={filters.batch}
          options={[
            all,
            ...batchList.map((x) => ({ value: x.id, label: x.label })),
          ]}
        />
        <Text name="college" label="College (exact)" value={filters.college} />
        <Text
          name="from"
          label="Period from"
          type="date"
          value={filters.from}
        />
        <Text name="to" label="Period to" type="date" value={filters.to} />
        <Button type="submit" variant="secondary">
          Apply filters
        </Button>
      </TableControls>
    </form>
  );
}

export async function OperationsReports({
  role,
  query,
  defaultKind,
  path,
}: {
  role: Viewer["role"];
  query: Record<string, unknown>;
  defaultKind?: Report;
  path?: string;
}) {
  const actor = await requireWorkspace(role),
    viewer = { id: actor.id, role };
  const endpoint = path ?? "/" + role + "/reports";
  const request = reports.safeParse(query.kind).data;
  const kind =
    request && allowedReport(viewer, request)
      ? request
      : (defaultKind ?? "enrollments");
  const filters = reportFilters(query),
    sort = reportSort(kind, query),
    page = pageNumber(query.page);
  const params = new URLSearchParams({ kind });
  const activeFilters: string[] = [];
  for (const [name, value] of Object.entries(filters))
    if (value) {
      params.set(name, value);
      activeFilters.push(
        name === "course"
          ? "Selected course"
          : name === "batch"
            ? "Selected batch"
            : name + " · " + value,
      );
    }
  params.set("sort", sort.key);
  params.set("dir", sort.direction);
  const db = getDb();
  const [totalCount, filteredCount, rows, filterControls] = await Promise.all([
    reportCount(db, viewer, kind, reportFilters({})),
    activeFilters.length ? reportCount(db, viewer, kind, filters) : undefined,
    reportRows(
      db,
      viewer,
      kind,
      filters,
      sort,
      pageSize,
      (page - 1) * pageSize,
    ),
    FiltersForm({ viewer, query, path: endpoint, kind }),
  ]);
  const kindHref = (item: Report) => {
    const next = new URLSearchParams(params);
    next.set("kind", item);
    next.delete("sort");
    next.delete("dir");
    return endpoint + "?" + next;
  };
  return (
    <>
      <PageHeader
        title={path ? reportLabel[kind] : "Reports"}
        eyebrow={role === "management" ? "Management" : undefined}
        breadcrumbs={
          role === "management"
            ? [
                { label: "Overview", href: "/management" },
                { label: path ? reportLabel[kind] : "Reports" },
              ]
            : undefined
        }
        description="Enrollment cohorts are filtered by start date. Contact periods use the contact date."
      />
      {!path && (
        <ChipFilter
          label="Choose a report"
          options={reports.options
            .filter((item) => allowedReport(viewer, item))
            .map((item) => ({
              label: reportLabel[item],
              href: kindHref(item),
              active: item === kind,
            }))}
        />
      )}
      <DataTable
        key={params.toString()}
        selectable={role !== "management"}
        title={reportLabel[kind]}
        columns={reportColumns(kind)}
        rows={rows}
        empty="No records match these filters."
        controls={filterControls}
        appliedFilters={activeFilters}
        server={{
          path: endpoint,
          page,
          pageSize,
          sort,
          source: {
            endpoint: "/api/operations/export?role=" + role + "&report=" + kind,
            query: params.toString(),
            totalCount,
            filteredCount: filteredCount ?? totalCount,
          },
        }}
      />
    </>
  );
}

export async function ManagementOverview({
  query,
  role = "management",
}: {
  query: Record<string, unknown>;
  role?: "management" | "admin";
}) {
  const actor = await requireWorkspace(role),
    viewer = { id: actor.id, role };
  const filters = reportFilters(query),
    db = getDb();
  const [{ metrics, years }, trends] = await Promise.all([
    managementMetrics(db, viewer, filters),
    managementTrends(db, viewer, filters),
  ]);
  const params = new URLSearchParams(
    Object.entries(filters).filter(([, value]) => Boolean(value)),
  );
  const route = role === "management" ? "/management" : "/admin/analytics";
  const show = (numerator: number, denominator: number) =>
    denominator
      ? Math.round((numerator * 1000) / denominator) / 10 + "%"
      : "Unavailable";
  const cards = [
    {
      title: "Active people",
      value: metrics.active_people,
      note: "Distinct interns in active or extended enrollments",
      target: "enrollments",
    },
    {
      title: "Active enrollments",
      value: metrics.active_enrollments,
      note: "Active and extended enrollment records",
      target: "enrollments",
    },
    {
      title: "Ongoing batches",
      value: metrics.ongoing_batches,
      note: "Active or upcoming batches with cohort members",
      target: "batches",
    },
    {
      title: "Pending applications",
      value: metrics.pending,
      note: "Applications awaiting review",
      target: "enrollments",
    },
    {
      title: "Contacts",
      value: metrics.inquiry,
      note: "Contact requests received during the selected period",
      target: "inquiries",
    },
    {
      title: "Milestone progress",
      value: show(metrics.milestone_done, metrics.milestones),
      note:
        metrics.milestone_done +
        " of " +
        metrics.milestones +
        " milestones · " +
        metrics.project_done +
        " of " +
        metrics.projects +
        " projects complete",
      target: "projects",
    },
    {
      title: "Overdue assignment reviews",
      value: metrics.reviews,
      note: "Submitted or under review after the assignment due date",
      target: "assignments",
    },
    {
      title: "Completion rate",
      value: show(metrics.completed, metrics.closed),
      note:
        metrics.completed +
        " completed of " +
        metrics.closed +
        " closed enrollments",
      target: "enrollments",
    },
    {
      title: "Hiring conversion",
      value: show(metrics.hired, metrics.completed),
      note:
        metrics.hired +
        " hired of " +
        metrics.completed +
        " completed enrollments",
      target: "enrollments",
    },
  ];
  const reportHref = (kind: string) => {
    const query = new URLSearchParams(params);
    query.set("kind", kind);
    return "/" + role + "/reports?" + query;
  };
  const headline = cards.filter((card) =>
    [
      "Active people",
      "Ongoing batches",
      "Pending applications",
      "Completion rate",
    ].includes(card.title),
  );
  const detail = cards.filter((card) => !headline.includes(card));
  const applied = [
    filters.course,
    filters.batch,
    filters.college,
    filters.from,
    filters.to,
  ].filter(Boolean).length;
  const period =
    filters.from || filters.to
      ? `${filters.from || "Start"} to ${filters.to || "today"}`
      : "All time";
  const maxCourse = Math.max(1, ...trends.courses.map((row) => row.enrolled));
  return (
    <>
      <PageHeader
        eyebrow={role === "management" ? "Management" : "Analytics"}
        title="Program overview"
        context={[
          period,
          applied
            ? `${applied} ${applied === 1 ? "filter" : "filters"} applied`
            : null,
        ]}
        actions={
          <Button asChild variant="carbon">
            <Link href={reportHref("enrollments")}>Open reports</Link>
          </Button>
        }
      />
      <details className="filter-disclosure" open={applied > 0}>
        <summary>
          Filters
          {applied > 0 && (
            <span className="chip" aria-hidden="true">
              {applied}
            </span>
          )}
        </summary>
        <FiltersForm viewer={viewer} query={query} path={route} />
      </details>
      <section
        aria-label="Key metrics"
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
      >
        {headline.map((card, index) => (
          <StatTile
            key={card.title}
            value={card.value}
            label={card.title}
            hint={card.note}
            href={reportHref(card.target)}
            highlight={index === 0}
          />
        ))}
      </section>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
        <SectionCard
          title="Enrollment trend"
          description="New enrollments by start month"
          id="trend"
        >
          <BarChart caption="Enrollments by start month" data={trends.months} />
        </SectionCard>
        <SectionCard
          title="Enrollments by course"
          description="Completion rate shown where enrollments have closed"
          id="courses"
        >
          {trends.courses.length ? (
            <ul className="bar-list">
              {trends.courses.map((row) => (
                <li key={row.course}>
                  <span className="flex justify-between gap-3 text-sm font-semibold">
                    <span className="truncate">{row.course}</span>
                    <span className="tabular-nums">{row.enrolled}</span>
                  </span>
                  <span
                    className="progress-track mt-2 block"
                    aria-hidden="true"
                  >
                    <span
                      className="progress-fill block"
                      style={{ width: `${(row.enrolled / maxCourse) * 100}%` }}
                    />
                  </span>
                  <span className="mt-1 block text-xs text-muted-foreground">
                    {row.active} active ·{" "}
                    {row.closed
                      ? `${Math.round((row.completed * 100) / row.closed)}% completion`
                      : "No closed enrollments yet"}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No enrollments match"
              description="Try a wider date range or clear the filters."
            />
          )}
        </SectionCard>
      </div>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] xl:items-start">
        <SectionCard title="Program health" id="program-health">
          <ul className="priority-list">
            {detail.map((card) => (
              <li key={card.title}>
                <Link href={reportHref(card.target)} className="priority-item">
                  <span className="grid min-w-0 gap-0.5">
                    <span className="font-semibold">{card.title}</span>
                    <span className="text-sm text-muted-foreground">
                      {card.note}
                    </span>
                  </span>
                  <span className="text-xl font-bold tabular-nums">
                    {card.value}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </SectionCard>
        <SectionCard title="Cohorts by start year" id="cohorts">
          {years.length ? (
            <ul className="grid gap-4">
              {years.map((year) => (
                <li key={year.cohort_year} className="grid gap-1.5">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-semibold">{year.cohort_year}</span>
                    <span className="text-muted-foreground tabular-nums">
                      {year.completed} of {year.enrolled} completed
                    </span>
                  </div>
                  <ProgressBar
                    value={Number(year.completed)}
                    max={Number(year.enrolled)}
                    label={`${year.cohort_year} completions`}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState
              title="No matching cohorts"
              description="Try a wider date range or clear the course and batch filters."
            />
          )}
        </SectionCard>
      </div>
      <SectionCard
        title="Reports"
        id="reports"
        description="Open a detailed, exportable report with the filters above."
      >
        <QuickLinks
          links={reports.options.map((kind) => ({
            href: reportHref(kind),
            label: reportLabel[kind],
            icon: FileTextIcon,
          }))}
        />
      </SectionCard>
    </>
  );
}
