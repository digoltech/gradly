import { sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { day } from "@/modules/admissions/rules";
import type { DailyDb } from "@/modules/daily/scope";
import type { TableRecord, TableSort, TableValue } from "@/lib/table-data";

export const reports = z.enum([
  "enrollments",
  "attendance",
  "assignments",
  "projects",
  "assessments",
  "performance",
  "inquiries",
  "batches",
  "mentors",
]);
export type Report = z.infer<typeof reports>;
export type Viewer = { id: string; role: "admin" | "mentor" | "management" };
const definitions: Record<Report, [string, string][]> = {
  enrollments: [
    ["status", "Enrollment status"],
    ["starts", "Start date"],
    ["ends", "End date"],
    ["hiring", "Latest hiring outcome"],
  ],
  attendance: [
    ["present", "Present or late"],
    ["absent", "Absent"],
    ["leave", "Approved leave"],
    ["pending", "Pending verification"],
    ["rate", "Attendance %"],
  ],
  assignments: [
    ["allocated", "Allocated"],
    ["submitted", "Awaiting review"],
    ["accepted", "Accepted"],
  ],
  projects: [
    ["allocated", "Allocated"],
    ["submitted", "Awaiting review"],
    ["completed", "Completed"],
  ],
  assessments: [
    ["allocated", "Allocated"],
    ["submitted", "Submitted or expired"],
    ["published", "Published grades"],
  ],
  performance: [
    ["version", "Scorecard version"],
    ["score", "Overall %"],
    ["published", "Published on"],
  ],
  inquiries: [
    ["course", "Course"],
    ["status", "Pipeline stage"],
    ["total", "Inquiries"],
  ],
  batches: [
    ["batch", "Batch"],
    ["course", "Course"],
    ["starts", "Start date"],
    ["ends", "End date"],
    ["total", "Enrollments"],
    ["completed", "Completed"],
  ],
  mentors: [
    ["mentor", "Mentor"],
    ["batches", "Batches with matching enrollments"],
    ["active", "Open enrollments"],
    ["reviews", "Pending assignment reviews"],
  ],
};
export const reportLabel: Record<Report, string> = {
  enrollments: "Enrollment history",
  attendance: "Attendance",
  assignments: "Assignment progress",
  projects: "Project progress",
  assessments: "Assessment results",
  performance: "Published performance",
  inquiries: "Inquiry pipeline",
  batches: "Batch and cohort history",
  mentors: "Mentor workload",
};
export function reportColumns(kind: Report) {
  const base = [
    ["name", "Intern"],
    ["batch", "Batch"],
    ["course", "Course"],
  ] as [string, string][];
  return [
    ...("inquiries batches mentors".split(" ").includes(kind) ? [] : base),
    ...definitions[kind],
  ].map(([key, label]) => ({ key, label, status: key === "status" }));
}
export function allowedReport(viewer: Viewer, kind: Report) {
  return viewer.role !== "mentor" || kind !== "inquiries";
}
export function reportFilters(query: Record<string, unknown>) {
  return {
    q: typeof query.q === "string" ? query.q.trim().slice(0, 100) : "",
    course: z.uuid().safeParse(query.course).data ?? "",
    batch: z.uuid().safeParse(query.batch).data ?? "",
    from: day.safeParse(query.from).data ?? "",
    to: day.safeParse(query.to).data ?? "",
    college:
      typeof query.college === "string"
        ? query.college.trim().slice(0, 120)
        : "",
  };
}
type Filters = ReturnType<typeof reportFilters>;
export function reportSort(
  kind: Report,
  query: Record<string, unknown>,
): TableSort {
  const columns = reportColumns(kind);
  return {
    key:
      columns.find((column) => column.key === query.sort)?.key ??
      columns[0].key,
    direction: query.dir === "desc" ? "desc" : "asc",
  };
}
const filter = (filters: Filters, viewer: Viewer) => sql`
  where (${filters.course}='' or b.course_id::text=${filters.course})
    and (${filters.batch}='' or b.id::text=${filters.batch})
    and (${filters.college}='' or lower(p.college)=lower(${filters.college}))
    and (nullif(${filters.from},'')::date is null or e.starts_on>=nullif(${filters.from},'')::date)
    and (nullif(${filters.to},'')::date is null or e.starts_on<=nullif(${filters.to},'')::date)
    and (${viewer.role}<>'mentor' or b.mentor_id=${viewer.id})
`;
function cohort(filters: Filters, viewer: Viewer) {
  return sql`with cohort as (
    select e.id, e.profile_id, e.batch_id, e.state, e.starts_on, e.ends_on, b.course_id, b.mentor_id,
      b.label as batch, c.title as course, p.name as name, b.time_zone
    from enrollments e join batches b on b.id=e.batch_id join courses c on c.id=b.course_id join intern_profiles p on p.id=e.profile_id
    ${filter(filters, viewer)}
  )`;
}
function rangeQueries(filters: Filters) {
  return sql`select i.id, i.status, i.course_id, i.application_id
    from inquiries i left join applications ap on ap.id=i.application_id left join intern_profiles ip on ip.user_id=ap.user_id
    where (${filters.course}='' or i.course_id::text=${filters.course})
      and (${filters.batch}='' or ap.batch_id::text=${filters.batch})
      and (${filters.college}='' or lower(coalesce(ip.college,i.college))=lower(${filters.college}))
      and (nullif(${filters.from},'')::date is null or (i.created_at at time zone 'Asia/Kolkata')::date>=nullif(${filters.from},'')::date)
      and (nullif(${filters.to},'')::date is null or (i.created_at at time zone 'Asia/Kolkata')::date<=nullif(${filters.to},'')::date)`;
}
const aggregates: Partial<Record<Report, SQL>> = {
  enrollments: sql`select e.state::text as status,e.starts_on::text as starts,e.ends_on::text as ends,
    (select h.kind::text from hiring_history h where h.enrollment_id=e.id order by h.created_at desc,h.id desc limit 1) as hiring`,
  attendance: sql`select count(*) filter(where a.status in ('present','late'))::int as present,
    count(*) filter(where a.status='absent')::int as absent,count(*) filter(where a.status='leave')::int as leave,
    count(*) filter(where a.status='pending')::int as pending,
    round(100.0*count(*) filter(where a.status in ('present','late'))/nullif(count(*) filter(where a.status in ('present','late','absent')),0),2)::float as rate
    from attendance a where a.enrollment_id=e.id and a.work_date between e.starts_on and e.ends_on and a.work_date<=(now() at time zone e.time_zone)::date`,
  assignments: sql`select count(*)::int as allocated,count(*) filter(where a.status in ('submitted','under_review'))::int as submitted,
    count(*) filter(where a.status='accepted')::int as accepted from assignment_allocations a where a.enrollment_id=e.id`,
  projects: sql`select count(*)::int as allocated,count(*) filter(where p.state='submitted')::int as submitted,
    count(*) filter(where p.state in ('completed','archived'))::int as completed from project_members m join projects p on p.id=m.project_id
    where m.enrollment_id=e.id and p.state<>'draft'`,
  assessments: sql`select count(distinct a.id)::int as allocated,count(distinct t.id) filter(where t.state in ('submitted','expired'))::int as submitted,
    count(distinct r.attempt_id) filter(where r.published_at is not null)::int as published from assessment_allocations a
    left join assessment_attempts t on t.allocation_id=a.id left join assessment_results r on r.attempt_id=t.id where a.enrollment_id=e.id`,
  performance: sql`select s.version,(s.overall_bps/100.0)::float as score,(s.created_at at time zone e.time_zone)::date::text as published
    from scorecards s where s.enrollment_id=e.id order by s.version desc limit 1`,
};
function dataset(viewer: Viewer, kind: Report, filters: Filters) {
  if (!allowedReport(viewer, kind))
    throw new Error("Report outside role scope.");
  if (kind === "inquiries")
    return sql`select coalesce(i.course_id::text,'none')||':'||i.status::text as id, coalesce(c.title,'Unassigned') as course,
    i.status::text as status,count(*)::int as total from (${rangeQueries(filters)}) i left join courses c on c.id=i.course_id group by i.course_id,c.title,i.status`;
  if (kind === "batches")
    return sql`${cohort(filters, viewer)}
    select b.id::text as id, b.label as batch,c.title as course,b.starts_on::text as starts,b.ends_on::text as ends,
      count(e.id)::int as total,count(e.id) filter(where e.state='completed')::int as completed
    from batches b join courses c on c.id=b.course_id left join cohort e on e.batch_id=b.id
    where (${viewer.role}<>'mentor' or b.mentor_id=${viewer.id})
      and (${filters.course}='' or b.course_id::text=${filters.course}) and (${filters.batch}='' or b.id::text=${filters.batch})
      and ((${filters.college}='' and ${filters.from}='' and ${filters.to}='') or e.id is not null)
    group by b.id,c.title`;
  if (kind === "mentors")
    return sql`${cohort(filters, viewer)}
    select u.id,u.name as mentor,count(distinct e.batch_id)::int as batches,
      count(distinct e.id) filter(where e.state in ('upcoming','active','extended','on_hold'))::int as active,
      count(distinct a.id) filter(where a.status in ('submitted','under_review'))::int as reviews
    from cohort e join users u on u.id=e.mentor_id left join assignment_allocations a on a.enrollment_id=e.id group by u.id`;
  return sql`${cohort(filters, viewer)}
    select e.id::text as id,e.name,e.batch,e.course,stats.* from cohort e left join lateral (${aggregates[kind]}) stats on true`;
}

function reportSearch(kind: Report, filters: Filters) {
  if (!filters.q) return sql`true`;
  const fields = reportColumns(kind).map(
    (column) => sql`r.${sql.identifier(column.key)}::text`,
  );
  return sql`concat_ws(' ', ${sql.join(fields, sql`, `)}) ilike ${"%" + filters.q + "%"}`;
}

export async function reportRows(
  db: DailyDb,
  viewer: Viewer,
  kind: Report,
  filters: Filters,
  sort: TableSort,
  limit: number,
  offset = 0,
  ids?: string[],
) {
  const field = sql.identifier(
    reportColumns(kind).some((x) => x.key === sort.key)
      ? sort.key
      : reportColumns(kind)[0].key,
  );
  const selected = sql`where ${reportSearch(kind, filters)} and ${
    ids
      ? sql`r.id in (${sql.join(
          ids.map((id) => sql`${id}`),
          sql`, `,
        )})`
      : sql`true`
  }`;
  if (ids && !ids.length) return [];
  const result = await db.execute<
    Record<string, TableValue> & { id: string }
  >(sql`select * from (${dataset(viewer, kind, filters)}) r ${selected}
    order by ${field} ${sort.direction === "desc" ? sql`desc` : sql`asc`} nulls last, id asc limit ${limit} offset ${offset}`);
  return result.rows.map(({ id, ...cells }): TableRecord => ({ id, cells }));
}
export async function reportCount(
  db: DailyDb,
  viewer: Viewer,
  kind: Report,
  filters: Filters,
) {
  const result = await db.execute<{ total: number }>(
    sql`select count(*)::int as total from (${dataset(viewer, kind, filters)}) r where ${reportSearch(kind, filters)}`,
  );
  return result.rows[0].total;
}

export async function managementMetrics(
  db: DailyDb,
  viewer: Viewer,
  filters: Filters,
) {
  const [result, years] = await Promise.all([
    db.execute<{
      active_people: number;
      active_enrollments: number;
      ongoing_batches: number;
      completed: number;
      closed: number;
      hired: number;
      projects: number;
      project_done: number;
      milestones: number;
      milestone_done: number;
      pending: number;
      inquiry: number;
      reviews: number;
    }>(sql`
      ${cohort(filters, viewer)}, scope_projects as (
        select distinct p.id,p.state from cohort e join project_members pm on pm.enrollment_id=e.id join projects p on p.id=pm.project_id
        where p.state<>'draft'
      ), scope_inquiries as (${rangeQueries(filters)})
      select
        count(distinct profile_id) filter(where state in ('active','extended'))::int as active_people,
        count(*) filter(where state in ('active','extended'))::int as active_enrollments,
        count(distinct e.batch_id) filter(where b.status in ('active','upcoming'))::int as ongoing_batches,
        count(*) filter(where e.state='completed')::int as completed,
        count(*) filter(where e.state in ('completed','discontinued','terminated'))::int as closed,
        count(*) filter(where e.state='completed' and hiring.kind='hired')::int as hired,
        (select count(*)::int from scope_projects) as projects,
        (select count(*)::int from scope_projects where state in ('completed','archived')) as project_done,
        (select count(*)::int from scope_projects sp join project_milestones pm on pm.project_id=sp.id) as milestones,
        (select count(*)::int from scope_projects sp join project_milestones pm on pm.project_id=sp.id where pm.state='completed') as milestone_done,
        (select count(*)::int from applications ap left join intern_profiles ip on ip.user_id=ap.user_id where ap.status='pending'
          and (${filters.course}='' or ap.course_id::text=${filters.course}) and (${filters.batch}='' or ap.batch_id::text=${filters.batch})
          and (${filters.college}='' or lower(coalesce(ap.draft->>'college',ip.college))=lower(${filters.college}))
          and (nullif(${filters.from},'')::date is null or (ap.created_at at time zone 'Asia/Kolkata')::date>=nullif(${filters.from},'')::date)
          and (nullif(${filters.to},'')::date is null or (ap.created_at at time zone 'Asia/Kolkata')::date<=nullif(${filters.to},'')::date)) as pending,
        (select count(*)::int from scope_inquiries) as inquiry,
        (select count(*)::int from cohort ce join assignment_allocations al on al.enrollment_id=ce.id join assignments a on a.id=al.assignment_id
          where al.status in ('submitted','under_review') and coalesce(al.revision_due_at,a.due_at)<now()) as reviews
      from cohort e join batches b on b.id=e.batch_id
        left join lateral (select h.kind from hiring_history h where h.enrollment_id=e.id order by h.created_at desc,h.id desc limit 1) hiring on true
    `),
    db.execute<{
      cohort_year: number;
      enrolled: number;
      completed: number;
    }>(sql`${cohort(filters, viewer)}
      select extract(year from starts_on)::int as cohort_year,count(*)::int as enrolled,count(*) filter(where state='completed')::int as completed
      from cohort group by 1 order by 1 desc limit 12`),
  ]);
  return { metrics: result.rows[0], years: years.rows };
}

/** Chart data for the management overview (kit p9): monthly enrollments and per-course outcomes, using the same cohort scope as the KPI cards. */
export async function managementTrends(
  db: DailyDb,
  viewer: Viewer,
  filters: Filters,
) {
  const [months, courseRows] = await Promise.all([
    db.execute<{
      month: string;
      label: string;
      enrolled: number;
    }>(sql`${cohort(filters, viewer)}
      select to_char(date_trunc('month',starts_on),'YYYY-MM') as month, to_char(date_trunc('month',starts_on),'Mon YY') as label, count(*)::int as enrolled
      from cohort group by 1,2 order by 1 desc limit 6`),
    db.execute<{
      course: string;
      enrolled: number;
      active: number;
      completed: number;
      closed: number;
    }>(sql`${cohort(filters, viewer)}
      select course, count(*)::int as enrolled, count(*) filter(where state in ('active','extended'))::int as active,
        count(*) filter(where state='completed')::int as completed, count(*) filter(where state in ('completed','discontinued','terminated'))::int as closed
      from cohort group by course order by enrolled desc limit 6`),
  ]);
  return {
    months: months.rows
      .map((row) => ({
        label: row.label,
        value: Number(row.enrolled),
        month: row.month,
      }))
      .toSorted((a, b) => a.month.localeCompare(b.month)),
    courses: courseRows.rows.map((row) => ({
      course: row.course,
      enrolled: Number(row.enrolled),
      active: Number(row.active),
      completed: Number(row.completed),
      closed: Number(row.closed),
    })),
  };
}
