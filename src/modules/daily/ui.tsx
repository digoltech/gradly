import Link from "next/link";
import Form from "next/form";
import {
  rosterCounts,
  rosterOptions,
  rosterPageSize,
  rosterRecords,
} from "./roster";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  attendance,
  attendancePolicies,
  attendanceRequests,
  batches,
  enrollments,
  internProfiles,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { TableControls, TableSearch } from "@/components/table-controls";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { formatDate, formatDay, formatMinute } from "@/lib/dates";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/ssr/CalendarCheck";
import { SignatureCard } from "@/components/signature-card";
import { SectionCard } from "@/components/section-card";
import { StatTile } from "@/components/stat-tile";
import { StatusBadge, statusTone } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/ssr/CheckCircle";
import { CircleIcon } from "@phosphor-icons/react/dist/ssr/Circle";
import { LockSimpleIcon } from "@phosphor-icons/react/dist/ssr/LockSimple";
import { requireIdentity, requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import { day, unresolvedStates } from "@/modules/admissions/rules";
import { TaskDownload } from "./task-file";
import { dailyIntern, dailyStaff } from "./actions";
import { localClock, workingDay } from "./attendance";
import { assignedBatchIds, readLearning } from "./learning";
import Markdown from "react-markdown";
import { Checkbox, ToggleChip } from "@/components/ui/checkbox";
import { FormSection } from "@/components/form-section";
import {
  batchHeatmap,
  dayCounts,
  heatmapRows,
  heatmapWeeks,
} from "./attendance-overview";

export function Meta({
  intent,
  fields = {},
}: {
  intent: string;
  fields?: Record<string, string>;
}) {
  return (
    <>
      <input type="hidden" name="intent" value={intent} />
      {Object.entries(fields).map(([key, value]) => (
        <input key={key} type="hidden" name={key} value={value} />
      ))}
    </>
  );
}
export function Panel({ children }: { children: React.ReactNode }) {
  return <section className="section-card">{children}</section>;
}
export function SafeMarkdown({ body }: { body: string }) {
  return (
    <div className="grid gap-3 break-words text-sm leading-6 [&_a]:text-primary [&_a]:underline [&_h1]:text-xl [&_h2]:text-lg [&_li]:ml-6 [&_ol]:list-decimal [&_pre]:overflow-x-auto [&_pre]:rounded-lg [&_pre]:bg-muted [&_pre]:p-3 [&_ul]:list-disc">
      <Markdown skipHtml disallowedElements={["img"]}>
        {body}
      </Markdown>
    </div>
  );
}
const words = (status: string) => status.replaceAll("_", " ");
const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const heatmapKey = [
  ["present", "Present"],
  ["late", "Late"],
  ["absent", "Absent"],
  ["leave", "Leave"],
  ["pending", "Pending"],
  ["none", "No record"],
  ["off", "Not a workday"],
] as const;
const hour = (value: number) =>
  String(Math.floor(value / 60)).padStart(2, "0") +
  ":" +
  String(value % 60).padStart(2, "0");

export async function loadInternPage(
  selected: string | undefined,
  route: string,
) {
  const actor = await requireIdentity();
  const items = await getDb()
    .select({
      id: enrollments.id,
      batchId: batches.id,
      label: batches.label,
      state: enrollments.state,
      start: enrollments.startsOn,
      end: enrollments.endsOn,
      zone: batches.timeZone,
    })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(eq(internProfiles.userId, actor.id))
    .orderBy(desc(enrollments.startsOn), desc(enrollments.id))
    .limit(100);
  if (!items.length) redirect("/access-denied");
  const choice = selected
    ? items.find((x) => x.id === selected)
    : items.find((x) => unresolvedStates.some((s) => s === x.state)) ||
      items[0];
  if (!choice) notFound();
  const picker =
    items.length > 1 ? (
      <nav className="flex flex-wrap gap-2" aria-label="Select enrollment">
        {items.map((x) => (
          <Button
            key={x.id}
            asChild
            variant={x.id === choice.id ? "secondary" : "outline"}
          >
            <Link
              aria-current={x.id === choice.id ? "page" : undefined}
              href={`${route}?enrollment=${x.id}`}
            >
              {x.label}
            </Link>
          </Button>
        ))}
      </nav>
    ) : null;
  return { actor, choice, picker };
}
export async function AttendancePage({
  selected,
  requestKind,
}: {
  selected?: string;
  requestKind?: "leave" | "correction";
}) {
  const { choice, picker } = await loadInternPage(
    selected,
    requestKind
      ? `/intern/attendance/${requestKind === "correction" ? "corrections" : "leave"}`
      : "/intern/attendance",
  );
  const clock = localClock(new Date(), choice.zone);
  const [policyRows, records, requests, counts] = await Promise.all([
    requestKind
      ? []
      : getDb()
          .select()
          .from(attendancePolicies)
          .where(eq(attendancePolicies.batchId, choice.batchId)),
    requestKind
      ? []
      : getDb()
          .select()
          .from(attendance)
          .where(eq(attendance.enrollmentId, choice.id))
          .orderBy(desc(attendance.workDate))
          .limit(450),
    getDb()
      .select()
      .from(attendanceRequests)
      .where(eq(attendanceRequests.enrollmentId, choice.id))
      .orderBy(desc(attendanceRequests.createdAt))
      .limit(50),
    requestKind
      ? []
      : getDb()
          .select({ status: attendance.status, n: sql<number>`count(*)::int` })
          .from(attendance)
          .where(eq(attendance.enrollmentId, choice.id))
          .groupBy(attendance.status),
  ]);
  const policy = policyRows[0],
    today = records.find((r) => r.workDate === clock.day);
  const count = (status: string) =>
    counts.find((x) => x.status === status)?.n ?? 0;
  const present = count("present") + count("late"),
    finalized = present + count("absent");
  const days = Array.from(
    {
      length: new Date(
        Date.UTC(
          Number(clock.day.slice(0, 4)),
          Number(clock.day.slice(5, 7)),
          0,
        ),
      ).getUTCDate(),
    },
    (_, index) => clock.day.slice(0, 8) + String(index + 1).padStart(2, "0"),
  );
  const canCheckIn = Boolean(
    policy &&
    !today &&
    workingDay(policy, clock.day) &&
    clock.minute >= policy.openAt &&
    clock.minute < policy.cutoffAt &&
    choice.start <= clock.day &&
    choice.end >= clock.day &&
    unresolvedStates.some((state) => state === choice.state),
  );
  const canCheckOut = Boolean(
    policy?.checkout && today?.checkedInAt && !today.checkedOutAt,
  );
  const firstWeekday = (new Date(days[0] + "T00:00:00Z").getUTCDay() + 6) % 7;
  const short: Record<string, string> = {
    present: "P",
    late: "L",
    absent: "A",
    leave: "Lv",
    pending: "?",
  };
  const base = `/intern/attendance`;
  const requestLinks = (
    <>
      <Button asChild variant="outline">
        <Link href={`${base}/leave?enrollment=${choice.id}`}>
          Request leave
        </Link>
      </Button>
      <Button asChild variant="outline">
        <Link href={`${base}/corrections?enrollment=${choice.id}`}>
          Request a correction
        </Link>
      </Button>
    </>
  );
  return (
    <>
      <PageHeader
        title={
          requestKind
            ? requestKind === "leave"
              ? "Request leave"
              : "Request a correction"
            : "My attendance"
        }
        breadcrumbs={
          requestKind
            ? [
                {
                  label: "Attendance",
                  href: `${base}?enrollment=${choice.id}`,
                },
                {
                  label:
                    requestKind === "leave"
                      ? "Request leave"
                      : "Request a correction",
                },
              ]
            : undefined
        }
        context={[
          formatDay(clock.day, {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          }),
          choice.label,
        ]}
        actions={requestKind ? undefined : requestLinks}
      />
      {picker}
      {!requestKind && (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:items-start">
            <SignatureCard
              tone="lime"
              eyebrow={today ? "Today / Recorded" : "Today / Not checked in"}
              icon={CalendarCheckIcon}
              title={policy ? formatMinute(policy.startAt) : "Schedule pending"}
              meta={
                policy
                  ? "Scheduled start"
                  : "Your batch is waiting for an attendance schedule."
              }
            >
              {policy && (
                <p className="text-sm font-semibold">
                  Check-in window {formatMinute(policy.openAt)}–
                  {formatMinute(policy.cutoffAt)} · late after{" "}
                  {formatMinute(policy.graceAt)}
                </p>
              )}
              {today && (
                <p role="status" className="text-base font-semibold capitalize">
                  {words(today.status)}
                  {today.checkedInAt
                    ? ` · checked in ${formatDate(today.checkedInAt, choice.zone)}`
                    : ""}
                </p>
              )}
              {!today && policy && !canCheckIn && (
                <p className="text-sm">
                  {!workingDay(policy, clock.day)
                    ? "Today isn't a scheduled workday."
                    : clock.minute < policy.openAt
                      ? `Check-in opens at ${formatMinute(policy.openAt)}.`
                      : clock.minute >= policy.cutoffAt
                        ? "Check-in is closed for today. Request a correction if you were working."
                        : "Check-in isn't available for this enrollment today."}
                </p>
              )}
              {canCheckIn && (
                <div className="mt-auto pt-2">
                  <AdmissionForm
                    bare
                    variant="carbon"
                    action={dailyIntern}
                    label="Check in now"
                  >
                    <Meta intent="checkin" fields={{ enrollment: choice.id }} />
                  </AdmissionForm>
                </div>
              )}
              {canCheckOut && (
                <div className="mt-auto pt-2">
                  <AdmissionForm
                    bare
                    variant="carbon"
                    action={dailyIntern}
                    label="Check out"
                  >
                    <Meta
                      intent="checkout"
                      fields={{ enrollment: choice.id }}
                    />
                  </AdmissionForm>
                </div>
              )}
            </SignatureCard>
            <div className="grid content-start gap-4">
              <div className="grid grid-cols-3 gap-3">
                <StatTile
                  value={present}
                  label="Present"
                  hint={count("late") ? `${count("late")} late` : undefined}
                />
                <StatTile
                  value={count("absent")}
                  label="Absent"
                  hint={
                    count("leave") ? `${count("leave")} on leave` : undefined
                  }
                />
                <StatTile
                  value={
                    finalized
                      ? `${Math.round((present / finalized) * 100)}%`
                      : "N/A"
                  }
                  label="Attendance"
                  hint={
                    finalized ? `of ${finalized} days` : "No finalized days"
                  }
                />
              </div>
              <SectionCard
                title={`${formatDay(clock.day, { month: "long", year: "numeric" })} attendance`}
                id="attendance-calendar"
              >
                <div className="calendar-grid" aria-hidden="true">
                  {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map(
                    (name) => (
                      <span key={name} className="calendar-head">
                        {name}
                      </span>
                    ),
                  )}
                </div>
                <ol className="calendar-grid -mt-2">
                  {days.map((date, index) => {
                    const status = records.find(
                      (x) => x.workDate === date,
                    )?.status;
                    return (
                      <li
                        key={date}
                        className="calendar-day"
                        data-today={date === clock.day}
                        style={
                          index === 0
                            ? { gridColumnStart: firstWeekday + 1 }
                            : undefined
                        }
                      >
                        <time dateTime={date}>{Number(date.slice(-2))}</time>
                        <span className="sr-only">
                          {formatDay(date, { day: "numeric", month: "long" })}:{" "}
                          {status ? words(status) : "no record"}
                        </span>
                        {status && (
                          <span aria-hidden="true">
                            <StatusBadge
                              status={short[status] ?? "?"}
                              tone={statusTone(status)}
                            />
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ol>
                <p className="text-xs text-muted-foreground">
                  Key: P = present, L = late, A = absent, Lv = leave, ? =
                  pending review
                </p>
              </SectionCard>
            </div>
          </div>
          <DataTable
            key={choice.id}
            title="Attendance history"
            context={`${choice.label} · ${choice.zone}`}
            filterKeys={["status", "month"]}
            columns={[
              { key: "date", label: "Work date" },
              { key: "status", label: "Status", status: true },
              { key: "checkIn", label: "Checked in" },
              { key: "checkOut", label: "Checked out" },
              { key: "month", label: "Month" },
            ]}
            rows={records.map((row) => ({
              id: row.id,
              cells: {
                date: formatDay(row.workDate),
                status: words(row.status),
                month: formatDay(row.workDate, {
                  month: "long",
                  year: "numeric",
                }),
                checkIn: row.checkedInAt
                  ? formatDate(row.checkedInAt, choice.zone)
                  : null,
                checkOut: row.checkedOutAt
                  ? formatDate(row.checkedOutAt, choice.zone)
                  : null,
              },
              sortValues: {
                date: row.workDate,
                checkIn: row.checkedInAt?.toISOString() ?? null,
                checkOut: row.checkedOutAt?.toISOString() ?? null,
              },
            }))}
            empty="No attendance records yet."
          />
        </>
      )}
      {requestKind && (
        <AdmissionForm
          className="section-card max-w-2xl"
          action={dailyIntern}
          label="Send request"
        >
          <p className="text-sm text-muted-foreground">
            {requestKind === "leave"
              ? "Your mentor reviews leave requests. You'll see the decision below."
              : "Explain what should change. Your mentor reviews corrections before attendance updates."}
          </p>
          <Meta
            intent="attendance-request"
            fields={{ enrollment: choice.id, kind: requestKind }}
          />
          <Text
            name="start"
            label={requestKind === "leave" ? "Start date" : "Work date"}
            type="date"
            required
          />
          {requestKind === "leave" ? (
            <Text name="end" label="End date" type="date" required />
          ) : (
            <input type="hidden" name="end" value="" />
          )}
          <Text
            name="reason"
            label="Reason and supporting details"
            area
            required
          />
        </AdmissionForm>
      )}
      <DataTable
        key={`requests-${choice.id}`}
        title="Recent attendance requests"
        context={choice.label}
        filterKeys={["kind", "status"]}
        columns={[
          { key: "kind", label: "Request" },
          { key: "start", label: "Start date" },
          { key: "end", label: "End date" },
          { key: "status", label: "Status", status: true },
          { key: "resolution", label: "Resolution" },
        ]}
        rows={requests.map((row) => ({
          id: row.id,
          cells: {
            kind: words(row.kind),
            start: formatDay(row.startsOn),
            end: row.endsOn ? formatDay(row.endsOn) : null,
            status: words(row.status),
            resolution: row.resolution,
          },
          sortValues: { start: row.startsOn, end: row.endsOn },
        }))}
        empty="No requests yet."
      />
    </>
  );
}

export async function StaffAttendance({
  role,
  batchId,
  date,
  query,
}: {
  role: "admin" | "mentor";
  batchId?: string;
  date?: string;
  query: Record<string, string | undefined>;
}) {
  const actor = await requireWorkspace(role);
  const db = getDb();
  const choices = await assignedBatchIds(db, actor.id, role === "admin");
  const selected = batchId ? choices.find((x) => x.id === batchId) : choices[0];
  if (batchId && !selected) notFound();
  if (!selected)
    return (
      <PageHeader
        title="Attendance"
        description="Set up or assign a batch to manage attendance."
      />
    );
  const batch = selected;
  const current = day.safeParse(date);
  const selectedDay = current.success
    ? current.data
    : localClock(new Date(), batch.timeZone).day;
  const input = rosterOptions(query);
  const scope = {
    batchId: batch.id,
    date: selectedDay,
    mentorId: role === "mentor" ? actor.id : undefined,
  };
  const params = new URLSearchParams({
    batch: batch.id,
    date: selectedDay,
    view: role,
    sort: input.sort.key,
    dir: input.sort.direction,
  });
  for (const key of ["q", "status", "reported"] as const)
    if (input[key]) params.set(key, input[key]);
  const [[policy], roster, counts, requests, pending, today, heatmap] =
    await Promise.all([
      db
        .select()
        .from(attendancePolicies)
        .where(eq(attendancePolicies.batchId, batch.id)),
      rosterRecords(
        scope,
        input,
        rosterPageSize,
        (input.page - 1) * rosterPageSize,
      ),
      rosterCounts(scope, input),
      db
        .select({ request: attendanceRequests, name: internProfiles.name })
        .from(attendanceRequests)
        .innerJoin(
          enrollments,
          eq(enrollments.id, attendanceRequests.enrollmentId),
        )
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(eq(enrollments.batchId, batch.id))
        .orderBy(desc(attendanceRequests.createdAt))
        .limit(100),
      // Oldest pending first, so the queue is worked in order.
      db
        .select({ request: attendanceRequests, name: internProfiles.name })
        .from(attendanceRequests)
        .innerJoin(
          enrollments,
          eq(enrollments.id, attendanceRequests.enrollmentId),
        )
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(
          and(
            eq(enrollments.batchId, batch.id),
            eq(attendanceRequests.status, "pending"),
          ),
        )
        .orderBy(asc(attendanceRequests.createdAt))
        .limit(50),
      dayCounts(scope),
      batchHeatmap(scope),
    ]);
  const isToday = selectedDay === localClock(new Date(), batch.timeZone).day;
  const recorded = today.present + today.late;
  // Phones show only the last two weeks so the newest days are visible without scrolling.
  const olderDays = (heatmapWeeks - 2) * 7;
  const offDay = (date: string) => (policy ? !workingDay(policy, date) : false);
  return (
    <>
      <PageHeader
        title="Attendance"
        description={`${batch.label} · ${batch.timeZone}`}
      />

      <div className="attendance-ops">
        <SignatureCard
          tone="lime"
          eyebrow={isToday ? "Today" : "Work date"}
          icon={CalendarCheckIcon}
          title={formatDay(selectedDay, {
            weekday: "long",
            day: "numeric",
            month: "long",
          })}
          meta={
            today.total
              ? `${recorded} of ${today.total} ${today.total === 1 ? "intern" : "interns"} checked in`
              : "No interns in this batch yet."
          }
        >
          <dl className="today-counts">
            {(
              [
                ["Present", today.present],
                ["Late", today.late],
                ["Absent", today.absent],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm font-semibold">
            {[
              `${today.leave} on leave`,
              `${today.pending} pending`,
              `${today.none} no record`,
            ].join(" · ")}
          </p>
          {offDay(selectedDay) && (
            <p className="text-sm">Not a scheduled workday.</p>
          )}
        </SignatureCard>
        <SectionCard
          title="Requests to review"
          id="attendance-requests"
          description={
            pending.length
              ? `${pending.length} waiting · oldest first`
              : "Leave and correction requests from interns appear here."
          }
        >
          {pending.length ? (
            <ul className="request-queue">
              {pending.map(({ request, name }) => (
                <li key={request.id} className="request-item">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <span className="grid min-w-0">
                      <span className="font-semibold">{name}</span>
                      <span className="text-sm text-muted-foreground">
                        {formatDay(request.startsOn)}
                        {request.endsOn && request.endsOn !== request.startsOn
                          ? ` – ${formatDay(request.endsOn)}`
                          : ""}
                      </span>
                    </span>
                    <StatusBadge status={words(request.kind)} />
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {request.reason}
                  </p>
                  <AdmissionForm bare hideSubmit action={dailyStaff}>
                    <Meta
                      intent="review-attendance"
                      fields={{ batchId: batch.id, requestId: request.id }}
                    />
                    {/* Disabled default button: pressing Enter in the reason field must not approve or decline. */}
                    <button type="submit" disabled hidden aria-hidden="true" />
                    <div
                      className={
                        request.kind === "correction"
                          ? "grid gap-3 sm:grid-cols-2"
                          : "grid gap-3"
                      }
                    >
                      {request.kind === "correction" ? (
                        <Select
                          name="status"
                          label="Corrected status if approved"
                          value="present"
                          options={options(["present", "late", "absent"])}
                          required
                        />
                      ) : (
                        <input name="status" type="hidden" value="absent" />
                      )}
                      <Text
                        name="reason"
                        fieldId={`reason-${request.id}`}
                        label="Decision reason"
                        required
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button type="submit" name="resolution" value="approved">
                        Approve
                        <span className="sr-only">
                          {" "}
                          {words(request.kind)} request from {name}
                        </span>
                      </Button>
                      <Button
                        type="submit"
                        variant="outline"
                        name="resolution"
                        value="rejected"
                      >
                        Decline
                        <span className="sr-only">
                          {" "}
                          {words(request.kind)} request from {name}
                        </span>
                      </Button>
                    </div>
                  </AdmissionForm>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-4 text-sm text-muted-foreground">
              You&apos;re all caught up.
            </p>
          )}
        </SectionCard>
      </div>

      <SectionCard
        title="Batch heatmap"
        id="attendance-heatmap"
        description={`Last ${heatmapWeeks} weeks (2 on small screens) to ${formatDay(selectedDay, { day: "numeric", month: "short" })}${heatmap.more ? ` · first ${heatmapRows} interns by name` : ""}`}
      >
        {heatmap.rows.length ? (
          <>
            <div
              className="heatmap-scroll"
              role="region"
              aria-label="Batch attendance heatmap"
              tabIndex={0}
            >
              <table className="heatmap">
                <caption className="sr-only">
                  Attendance status for each intern,{" "}
                  {formatDay(heatmap.days[0])} to {formatDay(selectedDay)}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      <span className="sr-only">Intern</span>
                    </th>
                    {heatmap.days.map((date, index) => (
                      <th
                        key={date}
                        scope="col"
                        data-older={index < olderDays || undefined}
                        data-off={offDay(date) || undefined}
                        data-current={date === selectedDay || undefined}
                      >
                        <span aria-hidden="true">{Number(date.slice(-2))}</span>
                        <span className="sr-only">{formatDay(date)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {heatmap.rows.map((person) => (
                    <tr key={person.id}>
                      <th scope="row">{person.name}</th>
                      {person.cells.map((status, index) => {
                        const date = heatmap.days[index],
                          off = offDay(date);
                        return (
                          <td
                            key={date}
                            data-status={status ?? (off ? "off" : "none")}
                            data-older={index < olderDays || undefined}
                          >
                            <span className="sr-only">
                              {status
                                ? words(status)
                                : off
                                  ? "not a workday"
                                  : "no record"}
                            </span>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="heatmap-legend" aria-label="Heatmap key">
              {heatmapKey.map(([key, label]) => (
                <li key={key}>
                  <span data-status={key} aria-hidden="true" />
                  {label}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="py-4 text-sm text-muted-foreground">
            No enrollments in this batch.
          </p>
        )}
      </SectionCard>

      <DataTable
        key={`${batch.id}-${selectedDay}`}
        title="Attendance roster"
        server={{
          path: `/${role}/attendance`,
          page: input.page,
          pageSize: rosterPageSize,
          sort: input.sort,
          source: {
            endpoint: "/api/daily/attendance-export",
            query: params.toString(),
            totalCount: counts.total,
            filteredCount: counts.filtered,
          },
        }}
        appliedFilters={[input.q, input.status, input.reported].filter(Boolean)}
        controls={
          <Form
            key={params.toString()}
            action={`/${role}/attendance`}
            className="table-controls-form"
          >
            <TableControls
              search={
                <TableSearch
                  name="q"
                  defaultValue={input.q}
                  label="Search roster"
                  placeholder="Search interns…"
                />
              }
            >
              <Select
                label="Batch"
                name="batch"
                value={batch.id}
                options={choices.map((x) => ({ value: x.id, label: x.label }))}
              />
              <Text
                name="date"
                label="Work date"
                type="date"
                value={selectedDay}
              />
              <Select
                name="status"
                label="Status"
                value={input.status}
                options={[
                  { value: "", label: "All" },
                  ...options(["present", "late", "pending", "absent", "leave"]),
                  { value: "No record", label: "No record" },
                ]}
              />
              <Select
                name="reported"
                label="Reported status"
                value={input.reported}
                options={[
                  { value: "", label: "All" },
                  ...options(["present", "late", "pending", "absent", "leave"]),
                ]}
              />
              <input type="hidden" name="sort" value={input.sort.key} />
              <input type="hidden" name="dir" value={input.sort.direction} />
              <div className="table-filter-actions">
                <Button variant="secondary" type="submit">
                  Apply filters
                </Button>
                {(input.q || input.status || input.reported) && (
                  <Button variant="ghost" asChild>
                    <Link
                      href={`/${role}/attendance?batch=${encodeURIComponent(batch.id)}&date=${encodeURIComponent(selectedDay)}`}
                    >
                      Clear filters
                    </Link>
                  </Button>
                )}
              </div>
            </TableControls>
          </Form>
        }
        context={`${batch.label} · ${selectedDay} · ${batch.timeZone}`}
        selectionForm={
          policy ? { id: "record-attendance", name: "enrollment" } : undefined
        }
        columns={[
          { key: "name", label: "Intern" },
          { key: "status", label: "Status", status: true },
          { key: "reported", label: "Reported status" },
          { key: "in", label: "Check-in" },
        ]}
        rows={roster}
        empty="No enrollments in this batch."
      />
      {policy && counts.total > 0 && (
        <AdmissionForm
          id="record-attendance"
          action={dailyStaff}
          label="Record attendance"
        >
          <Meta
            intent="mark"
            fields={{ batchId: batch.id, date: selectedDay }}
          />
          <h2 className="font-semibold">Update selected attendance records</h2>
          <Select
            label="Record status"
            name="status"
            options={options(["present", "late", "absent", "leave", "pending"])}
            required
          />
          <Text name="reason" label="Reason" required />
        </AdmissionForm>
      )}
      <AdmissionForm
        action={dailyStaff}
        label="Save attendance schedule"
        submitUrl="/api/workspace/save?operation=attendance-policy"
        sticky
      >
        <Meta intent="attendance-policy" fields={{ batchId: batch.id }} />
        <h2 className="text-lg font-semibold">
          Attendance and release settings
        </h2>
        <FormSection
          title="Working days"
          description="Interns can check in on these days."
          columns={1}
        >
          <fieldset className="grid gap-2">
            <legend className="sr-only">Working days</legend>
            <div className="flex flex-wrap gap-2">
              {weekdays.map((label, day) => (
                <ToggleChip
                  key={day}
                  name="day"
                  value={day}
                  defaultChecked={
                    policy?.days.includes(day) ?? (day >= 1 && day <= 5)
                  }
                  label={label.slice(0, 3)}
                  srLabel={label.slice(3)}
                />
              ))}
            </div>
          </fieldset>
        </FormSection>
        <FormSection
          title="Check-in window"
          description={`Local times in ${batch.timeZone}.`}
        >
          {[
            ["openAt", "Check-in opens", 585],
            ["startAt", "Work starts", 600],
            ["graceAt", "Grace ends", 615],
            ["cutoffAt", "Check-in closes", 720],
            ["endAt", "Work ends", 1140],
          ].map(([key, label, example]) => (
            <Text
              key={key}
              name={String(key)}
              label={String(label)}
              type="time"
              value={hour(policy?.[key as "openAt"] ?? Number(example))}
              required
            />
          ))}
        </FormSection>
        <FormSection title="Holidays and lesson release">
          <Text
            name="holidays"
            label="Holiday dates (YYYY-MM-DD, one per line)"
            area
            value={policy?.holidays.join("\n")}
          />
          <Text
            name="releaseOffset"
            label="Lesson release offset in days"
            type="number"
            value={policy?.releaseOffset ?? 0}
            required
          />
        </FormSection>
        <FormSection title="Rules" columns={1}>
          <Checkbox
            name="checkout"
            defaultChecked={policy?.checkout}
            label="Enable check-out"
          />
          <Checkbox
            name="verify"
            defaultChecked={policy?.verify}
            label="Require manual check-in verification"
          />
        </FormSection>
      </AdmissionForm>
      <DataTable
        key={`staff-requests-${batch.id}`}
        title="Leave and correction history"
        context={batch.label}
        filterKeys={["kind", "status"]}
        columns={[
          { key: "name", label: "Intern" },
          { key: "kind", label: "Request" },
          { key: "start", label: "Start date" },
          { key: "end", label: "End date" },
          { key: "status", label: "Status", status: true },
          { key: "resolution", label: "Resolution" },
        ]}
        rows={requests.map(({ request, name }) => ({
          id: request.id,
          cells: {
            name,
            kind: words(request.kind),
            start: formatDay(request.startsOn),
            end: request.endsOn ? formatDay(request.endsOn) : null,
            status: words(request.status),
            resolution: request.resolution,
          },
          sortValues: { start: request.startsOn, end: request.endsOn },
        }))}
        empty="No requests yet."
      />
    </>
  );
}

type OutlineLesson = {
  id: string;
  title: string;
  module: string;
  week: number;
  day: number;
  released: boolean;
  done: boolean;
  required: boolean;
};
function LessonOutline({
  lessons,
  current,
  link,
}: {
  lessons: OutlineLesson[];
  current?: string;
  link: (id: string) => string;
}) {
  const weeks = [...new Set(lessons.map((x) => x.week))];
  return (
    <nav aria-label="Course outline">
      <ol className="grid gap-4">
        {weeks.map((week) => (
          <li key={week} className="grid gap-1">
            <h3 className="px-2.5 text-eyebrow text-muted-foreground">
              Week {week}
            </h3>
            <ol className="grid gap-0.5">
              {lessons
                .filter((x) => x.week === week)
                .map((item) => {
                  const Icon = item.done
                    ? CheckCircleIcon
                    : item.released
                      ? CircleIcon
                      : LockSimpleIcon;
                  const state = item.done
                    ? "Complete"
                    : item.released
                      ? "Available"
                      : "Locked";
                  const body = (
                    <>
                      <Icon
                        size={18}
                        weight={item.done ? "fill" : "regular"}
                        aria-hidden="true"
                        className={`mt-0.5 shrink-0 ${item.done ? "text-success" : ""}`}
                      />
                      <span className="grid min-w-0 gap-0.5">
                        <span className="font-semibold">{item.title}</span>
                        <span className="text-xs text-muted-foreground">
                          Day {item.day} · {item.module}
                          {item.required ? "" : " · Optional"}
                        </span>
                      </span>
                      <span className="sr-only">
                        , {state}
                        {item.required ? ", Required" : ""}
                      </span>
                    </>
                  );
                  return (
                    <li key={item.id}>
                      {item.released ? (
                        <Link
                          className="outline-link"
                          aria-current={
                            item.id === current ? "page" : undefined
                          }
                          href={link(item.id)}
                        >
                          {body}
                        </Link>
                      ) : (
                        <span className="outline-link" aria-disabled="true">
                          {body}
                        </span>
                      )}
                    </li>
                  );
                })}
            </ol>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export async function LearningPage({
  selected,
  lessonId,
}: {
  selected?: string;
  lessonId?: string;
}) {
  const { actor, choice, picker } = await loadInternPage(
    selected,
    "/intern/learning",
  );
  const data = await readLearning(getDb(), actor.id, choice.id);
  const required = data.lessons.filter((x) => x.required),
    count = required.filter((x) => x.done).length;
  const link = (id: string) => `/intern/learning/${id}?enrollment=${choice.id}`;
  const outlineHref = `/intern/learning?enrollment=${choice.id}`;
  const progress = (
    <SignatureCard
      tone="blue"
      eyebrow="Course progress"
      headingLevel={2}
      title={
        required.length
          ? `${Math.round((count / required.length) * 100)}%`
          : "—"
      }
      meta={
        required.length
          ? `${count} of ${required.length} required lessons completed`
          : "No required lessons in this version."
      }
      progress={
        required.length
          ? {
              value: count,
              max: required.length,
              label: "Required lessons completed",
            }
          : undefined
      }
    />
  );
  if (lessonId) {
    const index = data.lessons.findIndex(
      (x) => x.id === lessonId && x.released,
    );
    const current = data.lessons[index];
    if (!current || current.body === null) notFound();
    const next = data.lessons.slice(index + 1).find((x) => x.released);
    const upcoming = data.lessons.slice(index + 1)[0];
    return (
      <>
        <PageHeader
          title={current.title}
          eyebrow={`Week ${current.week} / Day ${current.day}`}
          breadcrumbs={[
            { label: "Learning", href: outlineHref },
            { label: current.title },
          ]}
          context={[current.module, current.required ? "Required" : "Optional"]}
          actions={
            <StatusBadge status={current.done ? "Complete" : "In progress"} />
          }
        />
        <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
          <article className="grid gap-4 lg:order-2">
            {current.objectives && (
              <SectionCard title="What you'll learn">
                <SafeMarkdown body={current.objectives} />
              </SectionCard>
            )}
            <SectionCard title="Lesson">
              <SafeMarkdown body={current.body} />
              {(current.resourceUrl || current.resourceId) && (
                <div className="grid gap-2 border-t border-border pt-4">
                  <h3 className="font-semibold">Lesson resources</h3>
                  <div className="flex flex-wrap gap-2">
                    {current.resourceUrl && (
                      <Button asChild variant="outline">
                        <a
                          href={current.resourceUrl}
                          rel="noreferrer"
                          target="_blank"
                        >
                          Open lesson resource
                          <span className="sr-only"> (opens in a new tab)</span>
                        </a>
                      </Button>
                    )}
                    {current.resourceId && (
                      <TaskDownload
                        lessonId={current.id}
                        enrollmentId={choice.id}
                      />
                    )}
                  </div>
                </div>
              )}
            </SectionCard>
            <div className="flex flex-wrap items-center justify-between gap-3">
              {current.done ? (
                <p role="status" className="status-panel">
                  Lesson complete.
                </p>
              ) : (
                <AdmissionForm
                  bare
                  action={dailyIntern}
                  label="Mark topic complete"
                >
                  <Meta
                    intent="lesson"
                    fields={{ enrollment: choice.id, lesson: current.id }}
                  />
                </AdmissionForm>
              )}
              {next ? (
                <Button asChild variant="outline">
                  <Link href={link(next.id)}>Next: {next.title}</Link>
                </Button>
              ) : (
                upcoming && (
                  <p className="text-sm text-muted-foreground">
                    Next lesson unlocks soon: {upcoming.title}
                  </p>
                )
              )}
            </div>
          </article>
          <aside className="grid gap-4 lg:order-1 lg:sticky lg:top-24">
            {progress}
            {/* Visibility sits on plain wrappers: .section-card sets display outside Tailwind's layers and would override hidden / lg:hidden. */}
            <div className="lg:hidden">
              <details className="section-card">
                <summary className="cursor-pointer font-semibold">
                  Course outline
                </summary>
                <div className="mt-3">
                  <LessonOutline
                    lessons={data.lessons}
                    current={current.id}
                    link={link}
                  />
                </div>
              </details>
            </div>
            <div className="hidden lg:block">
              <div className="section-card max-h-[60vh] overflow-y-auto">
                <h2 className="text-lg font-semibold">Course outline</h2>
                <LessonOutline
                  lessons={data.lessons}
                  current={current.id}
                  link={link}
                />
              </div>
            </div>
          </aside>
        </div>
      </>
    );
  }
  const nextLesson = data.lessons.find((x) => x.released && !x.done);
  return (
    <>
      <PageHeader
        title="My curriculum"
        context={[choice.label, `Version ${data.version.version}`]}
        actions={
          nextLesson ? (
            <Button asChild>
              <Link href={link(nextLesson.id)}>Continue learning</Link>
            </Button>
          ) : undefined
        }
      />
      {picker}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <SectionCard
          title="Course outline"
          description={`${data.lessons.length} lessons · new lessons unlock as your internship progresses`}
        >
          {data.lessons.length ? (
            <LessonOutline lessons={data.lessons} link={link} />
          ) : (
            <EmptyState
              title="No lessons yet"
              description="This curriculum version has no lessons yet."
            />
          )}
        </SectionCard>
        <div className="grid gap-4 lg:sticky lg:top-24">
          {progress}
          {nextLesson && (
            <SectionCard title="Up next" headingLevel={2}>
              <div className="grid gap-1">
                <p className="font-semibold">{nextLesson.title}</p>
                <p className="text-sm text-muted-foreground">
                  Week {nextLesson.week} / Day {nextLesson.day} ·{" "}
                  {nextLesson.module}
                </p>
              </div>
              <div>
                <Button asChild variant="outline">
                  <Link href={link(nextLesson.id)}>Open lesson</Link>
                </Button>
              </div>
            </SectionCard>
          )}
          {data.version.overview && (
            <details className="section-card">
              <summary className="cursor-pointer font-semibold">
                About this curriculum
              </summary>
              <div className="mt-3">
                <SafeMarkdown body={data.version.overview} />
              </div>
            </details>
          )}
        </div>
      </div>
    </>
  );
}
