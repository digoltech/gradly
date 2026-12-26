import "server-only";
import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import type { AnyPgColumn, PgSelect } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  applications,
  applicationState,
  batches,
  batchState,
  courses,
  enrollmentState,
  enrollments,
  inquiries,
  inquiryState,
  internProfiles,
  programState,
  user,
} from "@/db/schema";
import { formatDate } from "@/lib/dates";
import type { TableColumn, TableRecord, TableSort } from "@/lib/table-data";
import { day, id, localDay } from "./rules";

type Database = GradmyDb | GradmyTransaction;
const column = (key: string, label: string, status = false): TableColumn => ({
  key,
  label,
  status,
});
const report = (title: string, sort: TableSort, columns: TableColumn[]) => ({
  title,
  sort,
  columns,
});

export const admissionReports = {
  courses: report("Courses", { key: "title", direction: "asc" }, [
    column("title", "Course"),
    column("category", "Category"),
    column("weeks", "Weeks"),
    column("status", "Status", true),
  ]),
  batches: report("Batches", { key: "start", direction: "desc" }, [
    column("name", "Batch"),
    column("course", "Course"),
    column("start", "Start date"),
    column("end", "End date"),
    column("status", "Status", true),
  ]),
  inquiries: report("Inquiries", { key: "created", direction: "desc" }, [
    column("name", "Name"),
    column("email", "Email"),
    column("status", "Status", true),
    column("source", "Source"),
    column("followUp", "Follow-up"),
    column("created", "Received"),
  ]),
  applications: report("Applications", { key: "created", direction: "desc" }, [
    column("name", "Applicant"),
    column("course", "Course"),
    column("status", "Status", true),
    column("email", "Email"),
    column("created", "Created"),
  ]),
  interns: report("Intern directory", { key: "name", direction: "asc" }, [
    column("name", "Name"),
    column("code", "Intern ID"),
    column("college", "College"),
    column("degree", "Degree"),
    column("year", "Graduation year"),
  ]),
};

export type AdmissionReport = keyof typeof admissionReports;
export const reportName = z.enum([
  "courses",
  "batches",
  "inquiries",
  "applications",
  "interns",
]);
const sourceOptions = z.enum([
  "website",
  "referral",
  "phone",
  "walk-in",
  "other",
]);

function parsed<T>(schema: z.ZodType<T>, value: unknown): T | undefined {
  const result = schema.safeParse(value);
  return result.success ? result.data : undefined;
}

function textFilter(value: unknown, limit: number) {
  return typeof value === "string"
    ? value.trim().slice(0, limit) || undefined
    : undefined;
}

export function reportFilters(
  section: AdmissionReport,
  input: Record<string, unknown>,
) {
  const states = {
    courses: programState.enumValues,
    batches: batchState.enumValues,
    inquiries: inquiryState.enumValues,
    applications: applicationState.enumValues,
    interns: enrollmentState.enumValues,
  };
  const formDates = section === "inquiries" || section === "applications";
  return {
    q: textFilter(input.q, 100),
    status: parsed(z.enum(states[section]), input.status),
    course: section !== "courses" ? parsed(id, input.course) : undefined,
    batch:
      section === "applications" || section === "interns"
        ? parsed(id, input.batch)
        : undefined,
    after: formDates ? parsed(day, input.after) : undefined,
    before: formDates ? parsed(day, input.before) : undefined,
    source:
      section === "inquiries" ? parsed(sourceOptions, input.source) : undefined,
    owner: section === "inquiries" ? textFilter(input.owner, 160) : undefined,
    due: section === "inquiries" && input.due === "yes" ? "yes" : undefined,
    college: section === "interns" ? textFilter(input.college, 160) : undefined,
    year:
      section === "interns"
        ? parsed(z.string().regex(/^\d{4}$/), input.year)
        : undefined,
  };
}

export function reportSort(
  section: AdmissionReport,
  input: Record<string, unknown>,
): TableSort {
  const definition = admissionReports[section];
  const key = definition.columns.find((field) => field.key === input.sort)?.key;
  return key
    ? { key, direction: input.dir === "desc" ? "desc" : "asc" }
    : definition.sort;
}

function searchColumns(
  search: string | undefined,
  ...columns: (AnyPgColumn | SQL)[]
) {
  if (!search) return undefined;
  return or(...columns.map((field) => ilike(field, `%${search}%`)));
}

const reportFields = {
  courses: {
    id: courses.id,
    title: courses.title,
    category: courses.category,
    weeks: courses.durationWeeks,
    status: courses.status,
  },
  batches: {
    id: batches.id,
    name: batches.label,
    course: courses.title,
    start: batches.startsOn,
    end: batches.endsOn,
    status: batches.status,
  },
  inquiries: {
    id: inquiries.id,
    name: inquiries.name,
    email: inquiries.email,
    status: inquiries.status,
    source: inquiries.source,
    followUp: inquiries.followUp,
    created: inquiries.createdAt,
  },
  applications: {
    id: applications.id,
    name: user.name,
    course: courses.title,
    status: applications.status,
    email: user.email,
    created: applications.createdAt,
  },
  interns: {
    id: internProfiles.id,
    name: internProfiles.name,
    code: internProfiles.internCode,
    college: internProfiles.college,
    degree: internProfiles.degree,
    year: internProfiles.graduationYear,
  },
} satisfies Record<AdmissionReport, Record<string, AnyPgColumn>>;

function buildReport(
  db: Database,
  section: AdmissionReport,
  filters: ReturnType<typeof reportFilters>,
  ids?: string[],
) {
  const {
    q,
    status,
    course,
    batch,
    after,
    before,
    source,
    owner,
    due,
    college,
    year,
  } = filters;
  const selected = (field: AnyPgColumn) =>
    ids ? inArray(field, ids) : undefined;
  const statusFilter = (field: AnyPgColumn) =>
    status ? eq(field, status) : undefined;
  const dates = (field: AnyPgColumn) =>
    and(
      after ? gte(field, new Date(after)) : undefined,
      before ? sql`${field} < (${before}::date + interval '1 day')` : undefined,
    );
  switch (section) {
    case "courses":
      return db
        .select(reportFields.courses)
        .from(courses)
        .where(
          and(
            selected(courses.id),
            searchColumns(q, courses.title, courses.category),
            statusFilter(courses.status),
          ),
        );
    case "batches":
      return db
        .select(reportFields.batches)
        .from(batches)
        .innerJoin(courses, eq(courses.id, batches.courseId))
        .where(
          and(
            selected(batches.id),
            searchColumns(q, batches.label, courses.title),
            course ? eq(batches.courseId, course) : undefined,
            statusFilter(batches.status),
          ),
        );
    case "inquiries":
      return db
        .select(reportFields.inquiries)
        .from(inquiries)
        .where(
          and(
            selected(inquiries.id),
            searchColumns(q, inquiries.name, inquiries.email),
            dates(inquiries.createdAt),
            statusFilter(inquiries.status),
            course ? eq(inquiries.courseId, course) : undefined,
            source ? eq(inquiries.source, source) : undefined,
            owner ? eq(inquiries.ownerId, owner) : undefined,
            due ? lte(inquiries.followUp, localDay()) : undefined,
          ),
        );
    case "applications":
      return db
        .select(reportFields.applications)
        .from(applications)
        .innerJoin(user, eq(user.id, applications.userId))
        .innerJoin(courses, eq(courses.id, applications.courseId))
        .where(
          and(
            selected(applications.id),
            searchColumns(
              q,
              user.name,
              user.email,
              sql`${applications.draft}->>'college'`,
            ),
            dates(applications.createdAt),
            statusFilter(applications.status),
            course ? eq(applications.courseId, course) : undefined,
            batch ? eq(applications.batchId, batch) : undefined,
          ),
        );
    case "interns":
      return db
        .select(reportFields.interns)
        .from(internProfiles)
        .where(
          and(
            selected(internProfiles.id),
            searchColumns(
              q,
              internProfiles.name,
              internProfiles.internCode,
              internProfiles.college,
              internProfiles.graduationYear,
            ),
            college ? ilike(internProfiles.college, `%${college}%`) : undefined,
            year ? eq(internProfiles.graduationYear, year) : undefined,
            course || batch || status
              ? sql`exists (
            select 1 from ${enrollments} join ${batches} on ${enrollments.batchId} = ${batches.id}
            where ${enrollments.profileId} = ${internProfiles.id}
              and ${course ? eq(batches.courseId, course) : sql`true`}
              and ${batch ? eq(batches.id, batch) : sql`true`}
              and ${statusFilter(enrollments.state) ?? sql`true`}
          )`
              : undefined,
          ),
        );
  }
}

export async function countReport(
  db: Database,
  section: AdmissionReport,
  filters: ReturnType<typeof reportFilters>,
) {
  const dataset = buildReport(db, section, filters).as("report");
  const [result] = await db.select({ total: count() }).from(dataset);
  return result.total;
}

function getRows<T extends PgSelect>(
  query: T,
  fields: Record<string, AnyPgColumn>,
  limit: number,
  offset: number,
  sort: TableSort,
) {
  const sortField = fields[sort.key];
  const rowId = fields.id;
  return query
    .orderBy(
      sort.direction === "asc" ? asc(sortField) : desc(sortField),
      asc(rowId),
    )
    .limit(limit)
    .offset(offset);
}

export async function reportRows(
  db: Database,
  section: AdmissionReport,
  filters: ReturnType<typeof reportFilters>,
  sort: TableSort,
  limit: number,
  offset = 0,
  ids?: string[],
): Promise<TableRecord[]> {
  const query = buildReport(db, section, filters, ids).$dynamic();
  const rows = await getRows(query, reportFields[section], limit, offset, sort);
  return rows.map(({ id: rowId, ...record }) => ({
    id: rowId,
    cells: Object.fromEntries(
      Object.entries(record).map(([key, value]) => [
        key,
        value instanceof Date
          ? formatDate(value)
          : key === "status" && typeof value === "string"
            ? value.replaceAll("_", " ")
            : value,
      ]),
    ),
  }));
}
