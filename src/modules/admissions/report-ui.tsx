import Link from "next/link";
import { PlusIcon as Plus } from "@phosphor-icons/react/dist/ssr/Plus";
import { and, asc, eq } from "drizzle-orm";
import { TableControls, TableSearch } from "@/components/table-controls";
import { ChipFilter } from "@/components/chip-filter";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import {
  applicationState,
  batches,
  batchState,
  courses,
  enrollmentState,
  inquiryState,
  programState,
  roleGrant,
  user,
} from "@/db/schema";
import { pageNumber, pageSize } from "@/lib/pagination";
import { adminForm } from "./actions";
import { Select, Text, options, type Option } from "./fields";
import { AdmissionForm } from "./form";
import {
  admissionReports,
  countReport,
  reportFilters,
  reportRows,
  reportSort,
  type AdmissionReport,
} from "./reports";
import { FormDialog } from "@/components/form-dialog";
import { InquiryBoard } from "./inquiry-board";
import { internSheetActions } from "./intern-sheet";

const boardLimit = 300;

const states = {
  courses: programState.enumValues,
  batches: batchState.enumValues,
  inquiries: inquiryState.enumValues,
  applications: applicationState.enumValues,
  interns: enrollmentState.enumValues,
};
const any = { value: "", label: "All" };
const sources = options(["website", "referral", "phone", "walk-in", "other"]);
const toOptions = (rows: { id: string; label: string }[]) =>
  rows.map((row) => ({ label: row.label, value: row.id }));
const byValue = (options: Option[], value: string | undefined) =>
  options.find((option) => option.value === value)?.label;
const batchOptions = () =>
  getDb()
    .select({ id: batches.id, label: batches.label })
    .from(batches)
    .orderBy(asc(batches.label))
    .limit(250)
    .then(toOptions);

export async function AdmissionReportPage({
  section,
  query,
  management = false,
  decisionFields,
}: {
  section: AdmissionReport;
  query: Record<string, unknown>;
  management?: boolean;
  decisionFields?: (list: Option[]) => React.ReactNode;
}) {
  const db = getDb();
  const definition = admissionReports[section];
  if (management)
    query = {
      q: query.q,
      college: query.college,
      year: query.year,
      page: query.page,
      sort: query.sort === "degree" ? undefined : query.sort,
      dir: query.dir,
    };
  const filters = reportFilters(section, query);
  const sort = reportSort(section, query);
  const showCourse = !management && section !== "courses";
  const showBatch =
    !management && (section === "interns" || section === "applications");
  const params = new URLSearchParams(
    Object.entries(filters).flatMap(([name, value]) =>
      value ? [[name, value]] : [],
    ),
  );
  const page = pageNumber(query.page);
  const board =
    section === "inquiries" && !management && query.view === "board";
  const [totalCount, filteredCount, rows, courseList, batchList, owners] =
    await Promise.all([
      countReport(db, section, reportFilters(section, {})),
      params.size ? countReport(db, section, filters) : undefined,
      board
        ? reportRows(
            db,
            section,
            { ...filters, status: undefined },
            sort,
            boardLimit + 1,
          )
        : reportRows(
            db,
            section,
            filters,
            sort,
            pageSize,
            (page - 1) * pageSize,
          ),
      showCourse
        ? db
            .select({ id: courses.id, label: courses.title })
            .from(courses)
            .orderBy(asc(courses.title))
            .limit(250)
            .then(toOptions)
        : [],
      showBatch ? batchOptions() : [],
      section === "inquiries"
        ? db
            .select({ id: user.id, label: user.name })
            .from(user)
            .innerJoin(
              roleGrant,
              and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "admin")),
            )
            .where(eq(user.status, "active"))
            .orderBy(asc(user.name))
            .limit(200)
            .then(toOptions)
        : [],
    ]);
  const internSheets =
    section === "interns" && !management
      ? await internSheetActions(rows.map((row) => row.id))
      : undefined;
  const pathname = management ? "/management/interns" : `/admin/${section}`;
  const statusOptions = options(states[section]);
  const statusLabel = section === "interns" ? "Enrollment status" : "Status";
  const queryKey = params.toString();
  if (
    sort.key !== definition.sort.key ||
    sort.direction !== definition.sort.direction
  ) {
    params.set("sort", sort.key);
    params.set("dir", sort.direction);
  }
  const activeFilters = [
    filters.q && `Search “${filters.q}”`,
    filters.course &&
      `Course: ${byValue(courseList, filters.course) ?? filters.course}`,
    filters.batch &&
      `Batch: ${byValue(batchList, filters.batch) ?? filters.batch}`,
    filters.status &&
      `${statusLabel}: ${byValue(statusOptions, filters.status)}`,
    filters.after && `From ${filters.after}`,
    filters.before && `Through ${filters.before}`,
    filters.source && `Source: ${byValue(sources, filters.source)}`,
    filters.owner &&
      `Owner: ${byValue(owners, filters.owner) ?? filters.owner}`,
    filters.due && "Follow-up due",
    filters.college && `College: ${filters.college}`,
    filters.year && `Graduation year: ${filters.year}`,
  ].filter((value): value is string => Boolean(value));
  const create =
    section === "courses"
      ? "course"
      : section === "batches"
        ? "batch"
        : section === "inquiries"
          ? "inquiry"
          : undefined;
  const columns = management
    ? definition.columns.filter((field) => field.key !== "degree")
    : definition.columns;
  const bulkDecision =
    section === "applications" && !management && decisionFields;
  const chipHref = (status: string) => {
    const next = new URLSearchParams(
      Object.entries(filters).flatMap(([name, value]) =>
        value && name !== "status" ? [[name, value]] : [],
      ),
    );
    if (status) next.set("status", status);
    const text = next.toString();
    return text ? `${pathname}?${text}` : pathname;
  };
  const viewHref = (view: "table" | "board") => {
    const next = new URLSearchParams(params);
    if (view === "board") {
      next.delete("status");
      next.set("view", "board");
    }
    const text = next.toString();
    return text ? `${pathname}?${text}` : pathname;
  };
  const viewToggle = section === "inquiries" && !management && (
    <nav className="view-toggle" aria-label="Inquiry view">
      <Link href={viewHref("table")} aria-current={board ? undefined : "page"}>
        Table
      </Link>
      <Link href={viewHref("board")} aria-current={board ? "page" : undefined}>
        Board
      </Link>
    </nav>
  );
  if (board)
    return (
      <>
        <PageHeader
          title={definition.title}
          context={[`${totalCount.toLocaleString("en-IN")} total`]}
          actions={
            <>
              {viewToggle}
              <Button asChild>
                <Link href={`${pathname}/new`}>
                  <Plus size={17} aria-hidden="true" />
                  New inquiry
                </Link>
              </Button>
            </>
          }
        />
        <form
          method="get"
          action={pathname}
          className="section-card table-controls-form"
        >
          <input type="hidden" name="view" value="board" />
          <TableControls
            search={
              <TableSearch
                name="q"
                defaultValue={filters.q}
                label="Search inquiries"
              />
            }
          >
            <Select
              name="source"
              label="Source"
              value={filters.source}
              options={[any, ...sources]}
            />
            <Select
              name="owner"
              label="Owner"
              value={filters.owner}
              options={[any, ...owners]}
            />
            <Select
              name="due"
              label="Follow-up"
              value={filters.due}
              options={[any, { value: "yes", label: "Due now" }]}
            />
            <div className="table-filter-actions">
              <Button variant="secondary" type="submit">
                Apply filters
              </Button>
              {activeFilters.length > 0 && (
                <Button variant="ghost" asChild>
                  <Link href={`${pathname}?view=board`}>Clear filters</Link>
                </Button>
              )}
            </div>
          </TableControls>
        </form>
        <InquiryBoard
          rows={rows.slice(0, boardLimit)}
          statuses={states.inquiries}
          truncated={rows.length > boardLimit}
        />
      </>
    );
  return (
    <>
      <PageHeader
        title={definition.title}
        context={[
          management
            ? "Read-only directory"
            : `${totalCount.toLocaleString("en-IN")} total`,
        ]}
        actions={
          <>
            {viewToggle}
            {create && (
              <Button asChild>
                <Link href={`${pathname}/new`}>
                  <Plus size={17} aria-hidden="true" />
                  New {create}
                </Link>
              </Button>
            )}
          </>
        }
      />

      {!management && (
        <ChipFilter
          label={`Filter ${definition.title.toLowerCase()} by status`}
          options={[
            { label: "All", href: chipHref(""), active: !filters.status },
            ...statusOptions.map((option) => ({
              label: option.label,
              href: chipHref(option.value),
              active: filters.status === option.value,
            })),
          ]}
        />
      )}
      <DataTable
        key={`records-${queryKey}`}
        selectable={!management}
        rowActions={internSheets}
        selectionForm={
          bulkDecision
            ? { id: "bulk-decision", name: "applicationId" }
            : undefined
        }
        bulkActions={
          bulkDecision ? (
            <FormDialog
              trigger="Decide on selected"
              triggerVariant="lime"
              title="Record a decision for the selected applications"
              description="Applies the same decision and message to every selected application that is still pending (up to 25 at a time). Each applicant is notified."
            >
              <AdmissionForm
                action={adminForm}
                id="bulk-decision"
                bare
                label="Record decisions"
              >
                <input type="hidden" name="intent" value="decision" />
                {decisionFields(batchList)}
              </AdmissionForm>
            </FormDialog>
          ) : undefined
        }
        mobileCards={management}
        title={definition.title}
        columns={columns}
        rows={rows.map((row) =>
          management
            ? {
                id: row.id,
                cells: {
                  name: row.cells.name,
                  code: row.cells.code,
                  college: row.cells.college,
                  year: row.cells.year,
                },
              }
            : { ...row, href: `${pathname}/${row.id}` },
        )}
        controls={
          <form
            key={`filters-${params.toString()}`}
            method="get"
            action={pathname}
            className="table-controls-form"
          >
            <TableControls
              search={
                <TableSearch
                  name="q"
                  defaultValue={filters.q}
                  label={`Search ${definition.title.toLowerCase()}`}
                />
              }
            >
              {showCourse && (
                <Select
                  name="course"
                  label="Course"
                  value={filters.course}
                  options={[any, ...courseList]}
                />
              )}
              {showBatch && (
                <Select
                  name="batch"
                  label="Batch"
                  value={filters.batch}
                  options={[any, ...batchList]}
                />
              )}
              {!management && (
                <Select
                  name="status"
                  label={statusLabel}
                  value={filters.status}
                  options={[any, ...statusOptions]}
                />
              )}
              {(section === "applications" || section === "inquiries") && (
                <>
                  <Text
                    name="after"
                    label="From date"
                    value={filters.after}
                    type="date"
                  />
                  <Text
                    name="before"
                    label="To date"
                    value={filters.before}
                    type="date"
                  />
                </>
              )}
              {section === "inquiries" && (
                <>
                  <Select
                    name="source"
                    label="Source"
                    value={filters.source}
                    options={[any, ...sources]}
                  />
                  <Select
                    name="owner"
                    label="Owner"
                    value={filters.owner}
                    options={[any, ...owners]}
                  />
                  <Select
                    name="due"
                    label="Follow-up"
                    value={filters.due}
                    options={[any, { value: "yes", label: "Due now" }]}
                  />
                </>
              )}
              {section === "interns" && (
                <>
                  <Text
                    name="college"
                    label="College"
                    value={filters.college}
                  />
                  <Text
                    name="year"
                    label="Graduation year"
                    value={filters.year}
                  />
                </>
              )}
              <input type="hidden" name="sort" value={sort.key} />
              <input type="hidden" name="dir" value={sort.direction} />
              <div className="table-filter-actions">
                <Button variant="secondary" type="submit">
                  Apply filters
                </Button>
                {activeFilters.length > 0 && (
                  <Button variant="ghost" asChild>
                    <Link href={pathname}>Clear filters</Link>
                  </Button>
                )}
              </div>
            </TableControls>
          </form>
        }
        appliedFilters={activeFilters}
        server={{
          path: pathname,
          page,
          pageSize,
          sort,
          source: {
            endpoint: `/api/admissions/export?report=${section}${management ? "&view=management" : ""}`,
            query: params.toString(),
            totalCount,
            filteredCount: filteredCount ?? totalCount,
          },
        }}
      />
    </>
  );
}
