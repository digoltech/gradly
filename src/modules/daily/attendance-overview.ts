import { and, asc, between, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { attendance, batches, enrollments, internProfiles } from "@/db/schema";
import { addDays } from "./attendance";

type Scope = { batchId: string; date: string; mentorId?: string };
export const heatmapWeeks = 4;
export const heatmapRows = 40;

/** Same batch check as the roster: mentors only ever see their own batch. */
const batchAccess = (scope: Scope) =>
  and(
    eq(enrollments.batchId, scope.batchId),
    scope.mentorId ? eq(batches.mentorId, scope.mentorId) : undefined,
  );

/** Attendance status totals for one work date across the batch roster; interns without a record count as "none". */
export async function dayCounts(scope: Scope) {
  const rows = await getDb()
    .select({
      status: sql<string>`coalesce(${attendance.status}::text, 'none')`,
      n: sql<number>`count(*)::int`,
    })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .leftJoin(
      attendance,
      and(
        eq(attendance.enrollmentId, enrollments.id),
        eq(attendance.workDate, scope.date),
      ),
    )
    .where(batchAccess(scope))
    .groupBy(sql`1`);
  const count = (status: string) =>
    rows.find((row) => row.status === status)?.n ?? 0;
  return {
    present: count("present"),
    late: count("late"),
    absent: count("absent"),
    leave: count("leave"),
    pending: count("pending"),
    none: count("none"),
    total: rows.reduce((sum, row) => sum + row.n, 0),
  };
}

/** Per-intern statuses for the weeks ending on the selected date, for the batch heatmap. */
export async function batchHeatmap(scope: Scope) {
  const days = Array.from({ length: heatmapWeeks * 7 }, (_, index) =>
    addDays(scope.date, index - heatmapWeeks * 7 + 1),
  );
  const people = await getDb()
    .select({ id: enrollments.id, name: internProfiles.name })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .where(batchAccess(scope))
    .orderBy(asc(internProfiles.name), asc(enrollments.id))
    .limit(heatmapRows + 1);
  const shown = people.slice(0, heatmapRows);
  const records = shown.length
    ? await getDb()
        .select({
          enrollmentId: attendance.enrollmentId,
          day: attendance.workDate,
          status: attendance.status,
        })
        .from(attendance)
        .where(
          and(
            inArray(
              attendance.enrollmentId,
              shown.map((person) => person.id),
            ),
            between(attendance.workDate, days[0], days.at(-1)!),
          ),
        )
    : [];
  const status = new Map(
    records.map((record) => [
      `${record.enrollmentId}:${record.day}`,
      record.status as string,
    ]),
  );
  return {
    days,
    more: people.length > heatmapRows,
    rows: shown.map((person) => ({
      ...person,
      cells: days.map((day) => status.get(`${person.id}:${day}`)),
    })),
  };
}
