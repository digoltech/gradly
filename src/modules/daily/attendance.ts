import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  attendance,
  attendanceChanges,
  attendancePolicies,
  attendanceRequests,
  batches,
  enrollments,
  internProfiles,
  notification,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  applicantChange,
  audit,
  auditedIndependentWrite,
  serializeAdmissions,
} from "@/modules/admissions/service";
import {
  batchManagementScope,
  ownedEnrollment,
  participating,
  staffChange,
} from "./scope";

type Policy = typeof attendancePolicies.$inferSelect;
type AttendanceStatus = typeof attendance.$inferSelect.status;
type Enrollment = typeof enrollments.$inferSelect;

export function localClock(now: Date, zone: string) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: [parts.year, parts.month, parts.day].join("-"),
    minute: Number(parts.hour) * 60 + Number(parts.minute),
  };
}
export function addDays(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function workingDay(policy: Policy, date: string) {
  return (
    date >= policy.effectiveOn &&
    policy.days.includes(new Date(date + "T00:00:00Z").getUTCDay()) &&
    !policy.holidays.includes(date)
  );
}
export function checkinStatus(policy: Policy, minute: number) {
  if (minute < policy.openAt)
    throw new AdmissionError("Check-in has not opened.");
  if (minute >= policy.cutoffAt)
    throw new AdmissionError(
      "Check-in closed. Request an attendance correction if needed.",
    );
  return minute <= policy.graceAt ? "present" : "late";
}
function activeOn(enrollment: Enrollment, day: string) {
  return (
    participating.some((x) => x === enrollment.state) &&
    day >= enrollment.startsOn &&
    day <= enrollment.endsOn
  );
}
async function approvedLeave(tx: GradmyTransaction, id: string, date: string) {
  const [row] = await tx
    .select({ id: attendanceRequests.id })
    .from(attendanceRequests)
    .where(
      and(
        eq(attendanceRequests.enrollmentId, id),
        eq(attendanceRequests.kind, "leave"),
        eq(attendanceRequests.status, "approved"),
        lte(attendanceRequests.startsOn, date),
        gte(attendanceRequests.endsOn, date),
      ),
    )
    .limit(1);
  return Boolean(row);
}
export async function saveAttendancePolicy(
  db: GradmyDb,
  actor: string,
  batchId: string,
  input: Omit<Policy, "batchId" | "effectiveOn" | "finalizedThrough">,
  now = new Date(),
) {
  // Authorization and the batch-local date are part of the guarded write.
  // Keep column order aligned with attendancePolicies for Drizzle's INSERT SELECT.
  // Intl accepts ISO numeric offsets; PostgreSQL's textual offsets use the
  // opposite sign (POSIX). Normalize those while leaving IANA zones intact.
  const zone = sql`case when ${batches.timeZone} ~ '^[+-][0-9]{2}(:?[0-9]{2})?$'
    then translate(left(${batches.timeZone},1),'+-','-+') || substr(${batches.timeZone},2,2)
      || case when length(${batches.timeZone})>3 then ':' || right(${batches.timeZone},2) else '' end
    else ${batches.timeZone} end`;
  const selection = db
    .select({
      batchId: batches.id,
      days: sql<
        number[]
      >`${sql.param(input.days, attendancePolicies.days)}::integer[]`.as(
        "days",
      ),
      openAt: sql<number>`${input.openAt}::integer`.as("openAt"),
      startAt: sql<number>`${input.startAt}::integer`.as("startAt"),
      graceAt: sql<number>`${input.graceAt}::integer`.as("graceAt"),
      cutoffAt: sql<number>`${input.cutoffAt}::integer`.as("cutoffAt"),
      endAt: sql<number>`${input.endAt}::integer`.as("endAt"),
      holidays: sql<
        string[]
      >`${sql.param(input.holidays, attendancePolicies.holidays)}::date[]`.as(
        "holidays",
      ),
      checkout: sql<boolean>`${input.checkout}::boolean`.as("checkout"),
      verify: sql<boolean>`${input.verify}::boolean`.as("verify"),
      effectiveOn:
        sql<string>`(${now.toISOString()}::timestamptz at time zone (${zone}))::date`.as(
          "effectiveOn",
        ),
      finalizedThrough: sql<string | null>`null::date`.as("finalizedThrough"),
      releaseOffset: sql<number>`${input.releaseOffset}::integer`.as(
        "releaseOffset",
      ),
    })
    .from(batches)
    .where(batchManagementScope(db, actor, batchId));
  const write = db
    .insert(attendancePolicies)
    .select(selection)
    .onConflictDoUpdate({ target: attendancePolicies.batchId, set: input })
    .returning({ id: attendancePolicies.batchId });
  if (
    !(await auditedIndependentWrite(
      db,
      actor,
      "attendance.policy_saved",
      "batch",
      write,
    ))
  ) {
    throw new AdmissionError("This batch is outside your staff access.");
  }
}
export async function checkInOrOut(
  db: GradmyDb,
  actor: string,
  id: string,
  checkout: boolean,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const { enrollment, batch } = await ownedEnrollment(tx, actor, id);
    const clock = localClock(now, batch.timeZone);
    const [policy] = await tx
      .select()
      .from(attendancePolicies)
      .where(eq(attendancePolicies.batchId, batch.id));
    if (
      !policy ||
      !activeOn(enrollment, clock.day) ||
      !workingDay(policy, clock.day) ||
      !["active", "upcoming"].includes(batch.status)
    )
      throw new AdmissionError(
        "Check-in is unavailable for this enrollment or work date.",
      );
    if (await approvedLeave(tx, id, clock.day))
      throw new AdmissionError("You have approved leave for today.");
    const [existing] = await tx
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.enrollmentId, id),
          eq(attendance.workDate, clock.day),
        ),
      );
    if (checkout) {
      if (
        !policy.checkout ||
        !existing?.checkedInAt ||
        clock.minute > policy.endAt
      )
        throw new AdmissionError("Check-out is unavailable.");
      if (!existing.checkedOutAt)
        await tx
          .update(attendance)
          .set({ checkedOutAt: now })
          .where(eq(attendance.id, existing.id));
      return "Check-out recorded.";
    }
    if (existing?.checkedInAt) return "Check-in already recorded.";
    if (existing)
      throw new AdmissionError(
        "Attendance is already recorded. Contact your mentor for a correction.",
      );
    const reportedStatus = checkinStatus(policy, clock.minute);
    await tx
      .insert(attendance)
      .values({
        enrollmentId: id,
        workDate: clock.day,
        status: policy.verify ? "pending" : reportedStatus,
        reportedStatus,
        checkedInAt: now,
      })
      .onConflictDoNothing({
        target: [attendance.enrollmentId, attendance.workDate],
      });
    return policy.verify
      ? "Checked in. Awaiting mentor verification."
      : "Check-in recorded.";
  });
}
export async function requestAttendance(
  db: GradmyDb,
  actor: string,
  id: string,
  kind: "leave" | "correction",
  start: string,
  end: string,
  reason: string,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const { enrollment, batch } = await ownedEnrollment(tx, actor, id);
    const today = localClock(now, batch.timeZone).day;
    if (!participating.some((state) => state === enrollment.state))
      throw new AdmissionError(
        "This enrollment is closed for attendance requests.",
      );
    if (
      start < enrollment.startsOn ||
      end > enrollment.endsOn ||
      start > end ||
      end > addDays(start, 30) ||
      (kind === "correction" && (start !== end || start > today))
    )
      throw new AdmissionError(
        "Choose dates within the enrollment. Corrections apply to one past or current work date.",
      );
    const [duplicate] = await tx
      .select({ id: attendanceRequests.id })
      .from(attendanceRequests)
      .where(
        and(
          eq(attendanceRequests.enrollmentId, id),
          eq(attendanceRequests.kind, kind),
          inArray(attendanceRequests.status, ["pending", "approved"]),
          lte(attendanceRequests.startsOn, end),
          gte(attendanceRequests.endsOn, start),
        ),
      );
    if (duplicate)
      throw new AdmissionError("A request already covers these dates.");
    await tx
      .insert(attendanceRequests)
      .values({ enrollmentId: id, kind, startsOn: start, endsOn: end, reason });
    if (batch.mentorId)
      await tx.insert(notification).values({
        userId: batch.mentorId,
        title: "New attendance request",
        body: `${batch.label} has a ${kind} request to review.`,
      });
  });
}
async function mark(
  tx: GradmyTransaction,
  actor: string,
  id: string,
  date: string,
  status: AttendanceStatus,
  reason: string,
) {
  const [before] = await tx
    .select()
    .from(attendance)
    .where(and(eq(attendance.enrollmentId, id), eq(attendance.workDate, date)));
  if (before?.status === status) return;
  const [after] = await tx
    .insert(attendance)
    .values({ enrollmentId: id, workDate: date, status })
    .onConflictDoUpdate({
      target: [attendance.enrollmentId, attendance.workDate],
      set: { status },
    })
    .returning({ id: attendance.id });
  await tx.insert(attendanceChanges).values({
    attendanceId: after.id,
    actorId: actor,
    previous: before?.status,
    next: status,
    reason,
  });
  await audit(tx, actor, "attendance.status_changed", "attendance", after.id);
}
export async function markAttendance(
  db: GradmyDb,
  actor: string,
  batchId: string,
  ids: string[],
  day: string,
  status: AttendanceStatus,
  reason: string,
  now = new Date(),
) {
  return staffChange(db, actor, batchId, async (tx, batch) => {
    const [policy] = await tx
      .select()
      .from(attendancePolicies)
      .where(eq(attendancePolicies.batchId, batchId));
    if (
      !policy ||
      !workingDay(policy, day) ||
      day > localClock(now, batch.timeZone).day
    )
      throw new AdmissionError("Select a past or current scheduled work date.");
    const enrollmentIds = [...new Set(ids)];
    const rows = await tx
      .select()
      .from(enrollments)
      .where(
        and(
          eq(enrollments.batchId, batchId),
          inArray(enrollments.id, enrollmentIds),
        ),
      );
    if (
      rows.length !== enrollmentIds.length ||
      rows.some((row) => day < row.startsOn || day > row.endsOn)
    )
      throw new AdmissionError(
        "Select enrollments in this batch for the chosen date.",
      );
    for (const row of rows) {
      if (status !== "leave" && (await approvedLeave(tx, row.id, day)))
        throw new AdmissionError(
          "Resolve approved leave before changing this work date.",
        );
      await mark(tx, actor, row.id, day, status, reason);
    }
  });
}
export async function decideAttendance(
  db: GradmyDb,
  actor: string,
  batchId: string,
  requestId: string,
  approve: boolean,
  reason: string,
  correction: "present" | "late" | "absent",
) {
  return staffChange(db, actor, batchId, async (tx) => {
    const [row] = await tx
      .select({
        request: attendanceRequests,
        enrollment: enrollments,
        userId: internProfiles.userId,
      })
      .from(attendanceRequests)
      .innerJoin(
        enrollments,
        eq(enrollments.id, attendanceRequests.enrollmentId),
      )
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .where(
        and(
          eq(attendanceRequests.id, requestId),
          eq(enrollments.batchId, batchId),
        ),
      );
    if (!row || row.request.status !== "pending")
      throw new AdmissionError(
        "This request is no longer pending in your batch.",
      );
    if (approve) {
      const [policy] = await tx
        .select()
        .from(attendancePolicies)
        .where(eq(attendancePolicies.batchId, batchId));
      if (!policy)
        throw new AdmissionError(
          "Set up attendance before approving this request.",
        );
      for (
        let day = row.request.startsOn;
        day <= row.request.endsOn;
        day = addDays(day, 1)
      ) {
        if (!workingDay(policy, day)) continue;
        if (
          row.request.kind === "correction" &&
          (await approvedLeave(tx, row.enrollment.id, day))
        )
          throw new AdmissionError(
            "Resolve approved leave before recording a correction.",
          );
        await mark(
          tx,
          actor,
          row.enrollment.id,
          day,
          row.request.kind === "leave" ? "leave" : correction,
          reason,
        );
      }
    }
    await tx
      .update(attendanceRequests)
      .set({
        status: approve ? "approved" : "rejected",
        reviewerId: actor,
        resolution: reason,
        reviewedAt: new Date(),
      })
      .where(eq(attendanceRequests.id, requestId));
    await audit(
      tx,
      actor,
      "attendance.request_reviewed",
      "attendance_request",
      requestId,
    );
    await tx.insert(notification).values({
      userId: row.userId,
      title: `Attendance request ${approve ? "approved" : "rejected"}`,
      body: reason,
    });
  });
}
export async function finalizeAttendance(db: GradmyDb, now = new Date()) {
  // Coarse, zone-free prefilter. Batch zones are validated with Intl, which accepts
  // offsets such as "-0530" that PostgreSQL's AT TIME ZONE rejects or reads with
  // the inverted POSIX sign. No zone is more than 14 hours ahead of UTC, so the
  // local day never exceeds UTC day + 1; the per-batch transaction below applies
  // the exact local day and cutoff with localClock.
  const latestLocalDay = addDays(now.toISOString().slice(0, 10), 1);
  const lastEligible = sql`LEAST(${batches.endsOn}, ${latestLocalDay}::date)`;
  const candidates = await db
    .select({ id: batches.id })
    .from(attendancePolicies)
    .innerJoin(batches, eq(batches.id, attendancePolicies.batchId))
    .where(
      and(
        inArray(batches.status, ["active", "upcoming"]),
        sql`
      GREATEST(${batches.startsOn}, ${attendancePolicies.effectiveOn}, ${attendancePolicies.finalizedThrough} + 1) <= ${lastEligible}
    `,
      ),
    )
    .orderBy(sql`${attendancePolicies.finalizedThrough} ASC NULLS FIRST`)
    .limit(100);
  let marked = 0;
  for (const { id } of candidates) {
    const count = await db.transaction(async (tx) => {
      await serializeAdmissions(tx);
      const [row] = await tx
        .select({ batch: batches, policy: attendancePolicies })
        .from(batches)
        .innerJoin(
          attendancePolicies,
          eq(attendancePolicies.batchId, batches.id),
        )
        .where(eq(batches.id, id));
      if (!row || !["active", "upcoming"].includes(row.batch.status)) return 0;
      const { batch, policy } = row,
        clock = localClock(now, batch.timeZone);
      const last =
        clock.minute < policy.cutoffAt ? addDays(clock.day, -1) : clock.day;
      const from = [
        batch.startsOn,
        policy.effectiveOn,
        policy.finalizedThrough
          ? addDays(policy.finalizedThrough, 1)
          : batch.startsOn,
      ]
        .sort()
        .at(-1)!;
      const through = [addDays(from, 30), batch.endsOn, last].sort()[0];
      if (from > through) return 0;
      const eligible = await tx
        .select()
        .from(enrollments)
        .where(
          and(
            eq(enrollments.batchId, id),
            inArray(enrollments.state, participating),
            lte(enrollments.startsOn, through),
            gte(enrollments.endsOn, from),
          ),
        );
      let added = 0;
      for (let day = from; day <= through; day = addDays(day, 1)) {
        if (!workingDay(policy, day)) continue;
        for (const enrollment of eligible) {
          if (
            !activeOn(enrollment, day) ||
            (await approvedLeave(tx, enrollment.id, day))
          )
            continue;
          const result = await tx
            .insert(attendance)
            .values({
              enrollmentId: enrollment.id,
              workDate: day,
              status: "absent",
            })
            .onConflictDoNothing()
            .returning({ id: attendance.id });
          added += result.length;
        }
      }
      await tx
        .update(attendancePolicies)
        .set({ finalizedThrough: through })
        .where(eq(attendancePolicies.batchId, id));
      return added;
    });
    marked += count;
  }
  return { marked };
}
