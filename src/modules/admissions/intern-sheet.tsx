import Link from "next/link";
import type { ReactNode } from "react";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { DetailSheet } from "@/components/detail-sheet";
import { KeyValueList } from "@/components/key-value-list";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import {
  attendance,
  batches,
  courses,
  enrollments,
  internProfiles,
} from "@/db/schema";

/**
 * "Preview" side sheets for the admin intern directory, built for the rows on the current page only.
 * Callers must already have checked the admin workspace; management's read-only directory does not use this.
 */
export async function internSheetActions(
  ids: string[],
): Promise<Record<string, ReactNode>> {
  if (!ids.length) return {};
  const db = getDb();
  const [profiles, enrolled] = await Promise.all([
    db.select().from(internProfiles).where(inArray(internProfiles.id, ids)),
    db
      .select({
        id: enrollments.id,
        profileId: enrollments.profileId,
        state: enrollments.state,
        startsOn: enrollments.startsOn,
        endsOn: enrollments.endsOn,
        batch: batches.label,
        course: courses.title,
      })
      .from(enrollments)
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .innerJoin(courses, eq(courses.id, batches.courseId))
      .where(inArray(enrollments.profileId, ids))
      .orderBy(desc(enrollments.createdAt)),
  ]);
  const attendanceRows = enrolled.length
    ? await db
        .select({
          enrollmentId: attendance.enrollmentId,
          status: attendance.status,
          count: sql<number>`count(*)::int`,
        })
        .from(attendance)
        .where(
          and(
            inArray(
              attendance.enrollmentId,
              enrolled.map((row) => row.id),
            ),
            sql`${attendance.status} <> 'pending'`,
          ),
        )
        .groupBy(attendance.enrollmentId, attendance.status)
    : [];
  const days = (enrollmentId: string, status: string) =>
    attendanceRows.find(
      (row) => row.enrollmentId === enrollmentId && row.status === status,
    )?.count ?? 0;

  return Object.fromEntries(
    profiles.map((profile) => {
      const mine = enrolled.filter((row) => row.profileId === profile.id);
      return [
        profile.id,
        <DetailSheet
          key={profile.id}
          title={profile.name}
          trigger={
            <>
              Preview<span className="sr-only"> {profile.name}</span>
            </>
          }
        >
          <p className="text-sm text-muted-foreground">
            {profile.internCode} · {profile.college}
          </p>
          <KeyValueList
            items={[
              {
                label: "Degree",
                value: `${profile.degree} · ${profile.graduationYear}`,
              },
              { label: "Phone", value: profile.phone },
              ...(profile.portfolio
                ? [{ label: "Portfolio", value: profile.portfolio }]
                : []),
            ]}
          />
          {profile.skills && (
            <div className="grid gap-1">
              <h3 className="text-sm font-semibold">Skills</h3>
              <p className="whitespace-pre-wrap text-sm">{profile.skills}</p>
            </div>
          )}
          <div className="grid gap-2">
            <h3 className="text-sm font-semibold">Enrollments</h3>
            {mine.length ? (
              mine.map((row) => {
                const present = days(row.id, "present"),
                  late = days(row.id, "late"),
                  absent = days(row.id, "absent"),
                  leave = days(row.id, "leave");
                const total = present + late + absent + leave;
                return (
                  <div
                    key={row.id}
                    className="grid gap-2 rounded-xl border border-border p-3 text-sm"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="grid">
                        <span className="font-semibold">{row.batch}</span>
                        <span className="text-muted-foreground">
                          {row.course}
                        </span>
                      </span>
                      <StatusBadge status={row.state} />
                    </div>
                    <span className="text-muted-foreground">
                      {row.startsOn} to {row.endsOn}
                    </span>
                    <span>
                      {total
                        ? `Attendance: ${Math.round(((present + late) * 100) / total)}% · ${present} present · ${late} late · ${absent} absent · ${leave} leave`
                        : "No attendance recorded yet."}
                    </span>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-muted-foreground">
                Not enrolled in a batch.
              </p>
            )}
          </div>
          <div>
            <Button asChild variant="outline">
              <Link href={`/admin/interns/${profile.id}`}>
                Open full record
              </Link>
            </Button>
          </div>
        </DetailSheet>,
      ];
    }),
  );
}
