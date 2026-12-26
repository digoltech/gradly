import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { attendance, batches, enrollments, internProfiles } from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { pageNumber } from "@/lib/pagination";
import type { TableRecord } from "@/lib/table-data";

export const rosterPageSize = 15;
type Query = Record<string, string | string[] | undefined>;
type Scope = { batchId: string; date: string; mentorId?: string };
const status = sql<string>`coalesce(${attendance.status}::text, 'No record')`;
const reported = sql<string>`coalesce(${attendance.reportedStatus}::text, '')`;
const sortFields = {
  name: internProfiles.name,
  status,
  reported,
  in: attendance.checkedInAt,
};

export function rosterOptions(query: Query) {
  const sort =
    typeof query.sort === "string" && Object.hasOwn(sortFields, query.sort)
      ? (query.sort as keyof typeof sortFields)
      : "name";
  const direction = query.dir === "desc" ? ("desc" as const) : ("asc" as const);
  return {
    page: pageNumber(query.page),
    sort: { key: sort, direction },
    q: typeof query.q === "string" ? query.q.trim().slice(0, 200) : "",
    status: typeof query.status === "string" ? query.status : "",
    reported: typeof query.reported === "string" ? query.reported : "",
  };
}

function batchAccess(scope: Scope) {
  return and(
    eq(enrollments.batchId, scope.batchId),
    scope.mentorId ? eq(batches.mentorId, scope.mentorId) : undefined,
  );
}

function attendanceForDay(date: string) {
  return and(
    eq(attendance.enrollmentId, enrollments.id),
    eq(attendance.workDate, date),
  );
}

function rosterFilter(input: ReturnType<typeof rosterOptions>) {
  const searchable = sql`concat_ws(' ', ${internProfiles.name}, ${status}, ${reported},
    to_char(${attendance.checkedInAt} at time zone ${batches.timeZone}, 'FMDD Mon YYYY, FMHH12:MI am'))`;
  return and(
    input.q
      ? sql`strpos(lower(${searchable}), lower(${input.q}::text)) > 0`
      : undefined,
    input.status ? sql`${status} = ${input.status}` : undefined,
    input.reported ? sql`${reported} = ${input.reported}` : undefined,
  );
}

export async function rosterCounts(
  scope: Scope,
  input: ReturnType<typeof rosterOptions>,
) {
  const filter = rosterFilter(input);
  const [counts] = await getDb()
    .select({
      total: sql<number>`count(*)::int`,
      filtered: filter
        ? sql<number>`(count(*) filter (where ${filter}))::int`
        : sql<number>`count(*)::int`,
    })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .leftJoin(attendance, attendanceForDay(scope.date))
    .where(batchAccess(scope));
  return counts;
}

export async function rosterRecords(
  scope: Scope,
  input: ReturnType<typeof rosterOptions>,
  limit: number,
  offset: number,
  ids?: string[],
): Promise<TableRecord[]> {
  const order = input.sort.direction === "asc" ? asc : desc;
  const result = await getDb()
    .select({
      id: enrollments.id,
      name: internProfiles.name,
      status: attendance.status,
      reported: attendance.reportedStatus,
      checkedIn: attendance.checkedInAt,
      zone: batches.timeZone,
    })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .leftJoin(attendance, attendanceForDay(scope.date))
    .where(
      and(
        batchAccess(scope),
        rosterFilter(input),
        ids ? inArray(enrollments.id, ids) : undefined,
      ),
    )
    .orderBy(order(sortFields[input.sort.key]), asc(enrollments.id))
    .limit(limit)
    .offset(offset);
  return result.map((row) => ({
    id: row.id,
    cells: {
      name: row.name,
      status: row.status ?? "No record",
      reported: row.reported,
      in: row.checkedIn ? formatDate(row.checkedIn, row.zone) : null,
    },
  }));
}
