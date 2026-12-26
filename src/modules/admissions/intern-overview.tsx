import Link from "next/link";
import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";
import { BookOpenTextIcon } from "@phosphor-icons/react/dist/ssr/BookOpenText";
import { CalendarCheckIcon } from "@phosphor-icons/react/dist/ssr/CalendarCheck";
import { ClipboardTextIcon } from "@phosphor-icons/react/dist/ssr/ClipboardText";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";
import { getDb } from "@/db";
import {
  allocations,
  assessmentAllocations,
  assessments,
  attendance,
  attendancePolicies,
  assignments,
  batches,
  curriculumVersions,
  enrollments,
  lessons,
  lessonCompletions,
  projectMembers,
  projectMilestones,
  projects,
} from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { PriorityList, type PriorityItem } from "@/components/priority-list";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { formatDate, formatDay, formatMinute } from "@/lib/dates";
import { dailyIntern } from "@/modules/daily/actions";
import { localClock, workingDay } from "@/modules/daily/attendance";
import { Suspense } from "react";
import { AdmissionForm } from "./form";
import { unresolvedStates } from "./rules";

type Enrollment = typeof enrollments.$inferSelect;
type Batch = typeof batches.$inferSelect;

function greeting(minute: number) {
  return minute < 720
    ? "Good morning"
    : minute < 1020
      ? "Good afternoon"
      : "Good evening";
}

/** Intern overview bento (brand kit page 2): check-in first on mobile, course / tasks / project / priorities on desktop. */
type OverviewProps = {
  actor: { id: string; name: string };
  choice: { enrollment: Enrollment; batch: Batch; course: string };
  course: string;
};

export function InternOverview({ actor, choice, course }: OverviewProps) {
  const clock = localClock(new Date(), choice.batch.timeZone);
  const firstName = actor.name.trim().split(/\s+/)[0] || "there";
  return (
    <>
      <PageHeader
        title={`${greeting(clock.minute)}, ${firstName}.`}
        context={[course, choice.batch.label]}
      />
      <div className="bento">
        <Suspense fallback={<p role="status">Loading attendance…</p>}>
          <AttendanceCard choice={choice} />
        </Suspense>
        <Suspense
          fallback={<p role="status">Loading course and priorities…</p>}
        >
          <OverviewCards choice={choice} course={course} />
        </Suspense>
      </div>
    </>
  );
}

async function OverviewCards({
  choice,
  course,
}: Pick<OverviewProps, "choice" | "course">) {
  const db = getDb();
  const now = new Date();
  const { enrollment, batch } = choice;
  const clock = localClock(now, batch.timeZone);
  const available = sql<boolean>`${lessons.id} is not null and ${lessonCompletions.lessonId} is null
    and ${enrollment.startsOn}::date + greatest(0, ${lessons.releaseDay} + coalesce(${attendancePolicies.releaseOffset}, 0)) <= ${clock.day}::date`;
  const live = unresolvedStates.some((state) => state === enrollment.state);
  const link = (route: string) =>
    `/intern/${route}?enrollment=${enrollment.id}`;

  const [[learning], openTasks, [project], [assessment]] = await Promise.all([
    db
      .select({
        total: sql<number>`(count(*) filter (where ${lessons.required}) over ())::int`,
        done: sql<number>`(count(*) filter (where ${lessons.required} and ${lessonCompletions.lessonId} is not null) over ())::int`,
        available,
        id: lessons.id,
        title: lessons.title,
        week: lessons.week,
        day: lessons.day,
      })
      .from(curriculumVersions)
      .leftJoin(lessons, eq(lessons.curriculumId, curriculumVersions.id))
      .leftJoin(
        lessonCompletions,
        and(
          eq(lessonCompletions.lessonId, lessons.id),
          eq(lessonCompletions.enrollmentId, enrollment.id),
        ),
      )
      .leftJoin(attendancePolicies, eq(attendancePolicies.batchId, batch.id))
      .where(
        and(
          eq(curriculumVersions.id, enrollment.curriculumId),
          sql`${curriculumVersions.publishedAt} is not null`,
        ),
      )
      .orderBy(
        sql`${available} desc`,
        asc(lessons.week),
        asc(lessons.day),
        asc(lessons.position),
        asc(lessons.id),
      )
      .limit(1),
    db
      .select({
        id: allocations.id,
        status: allocations.status,
        title: assignments.title,
        due: sql<Date>`coalesce(${allocations.revisionDueAt}, ${assignments.dueAt})`,
      })
      .from(allocations)
      .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
      .where(
        and(
          eq(allocations.enrollmentId, enrollment.id),
          eq(assignments.status, "published"),
          lte(assignments.opensAt, now),
          inArray(allocations.status, ["assigned", "draft", "revision"]),
        ),
      )
      .orderBy(
        asc(sql`coalesce(${allocations.revisionDueAt}, ${assignments.dueAt})`),
      )
      .limit(50),
    db
      .select({
        id: projects.id,
        title: projects.title,
        dueOn: projects.dueOn,
        done: sql<number>`count(*) filter (where ${projectMilestones.state}='completed')::int`,
        total: sql<number>`count(${projectMilestones.id})::int`,
      })
      .from(projectMembers)
      .innerJoin(
        projects,
        and(
          eq(projects.id, projectMembers.projectId),
          inArray(projects.state, [
            "assigned",
            "in_progress",
            "revision_requested",
            "submitted",
          ]),
        ),
      )
      .leftJoin(projectMilestones, eq(projectMilestones.projectId, projects.id))
      .where(eq(projectMembers.enrollmentId, enrollment.id))
      .groupBy(projects.id)
      .orderBy(asc(projects.dueOn))
      .limit(1),
    db
      .select({
        id: assessments.id,
        title: assessments.title,
        closesAt: assessments.closesAt,
      })
      .from(assessmentAllocations)
      .innerJoin(
        assessments,
        eq(assessments.id, assessmentAllocations.assessmentId),
      )
      .where(
        and(
          eq(assessmentAllocations.enrollmentId, enrollment.id),
          eq(assessments.state, "published"),
          sql`${assessments.closesAt} > now()`,
        ),
      )
      .orderBy(asc(assessments.closesAt), asc(assessments.id))
      .limit(1),
  ]);

  const requiredCount = learning?.total ?? 0;
  const doneCount = learning?.done ?? 0;
  const nextLesson = learning?.available ? learning : undefined;
  const priorities: PriorityItem[] = [
    ...(!enrollment.acknowledgedAt && live
      ? [
          {
            id: "onboarding",
            title: "Review your onboarding details",
            meta: "Read the joining instructions and acknowledge them",
            status: "pending",
            href: link("onboarding"),
          },
        ]
      : []),
    ...(nextLesson
      ? [
          {
            id: `lesson-${nextLesson.id}`,
            title: nextLesson.title ?? "",
            meta: `Lesson · Week ${nextLesson.week} / Day ${nextLesson.day}`,
            status: "available",
            href: `/intern/learning/${nextLesson.id}?enrollment=${enrollment.id}`,
          },
        ]
      : []),
    ...openTasks.slice(0, 2).map((task) => {
      const due = new Date(task.due);
      return {
        id: `task-${task.id}`,
        title: task.title,
        meta: `Assignment · due ${formatDate(due, batch.timeZone)}`,
        status:
          due < now
            ? "overdue"
            : task.status === "revision"
              ? "revision"
              : "pending",
        href: `/intern/assignments/${task.id}?enrollment=${enrollment.id}`,
      };
    }),
    ...(project
      ? [
          {
            id: `project-${project.id}`,
            title: project.title,
            meta: `Project · due ${formatDay(project.dueOn)}`,
            status: "in progress",
            href: `/intern/projects/${project.id}?enrollment=${enrollment.id}`,
          },
        ]
      : []),
    ...(assessment
      ? [
          {
            id: `assessment-${assessment.id}`,
            title: assessment.title,
            meta: `Assessment · closes ${formatDate(new Date(assessment.closesAt), batch.timeZone)}`,
            status: "scheduled",
            href: `/intern/assessments/${assessment.id}?enrollment=${enrollment.id}`,
          },
        ]
      : []),
  ].slice(0, 5);

  return (
    <>
      <SignatureCard
        tone="blue"
        eyebrow="My course"
        icon={BookOpenTextIcon}
        title={course}
        className="xl:col-start-1 xl:row-start-1"
        meta={
          learning
            ? requiredCount
              ? `${doneCount} of ${requiredCount} required lessons completed`
              : "No required lessons yet"
            : "Your curriculum isn't published yet"
        }
        progress={
          requiredCount
            ? { value: doneCount, max: requiredCount, label: "Course progress" }
            : undefined
        }
        action={{
          href: nextLesson
            ? `/intern/learning/${nextLesson.id}?enrollment=${enrollment.id}`
            : link("learning"),
          label: nextLesson ? "Continue learning" : "Open learning",
        }}
      />
      <SignatureCard
        tone="orange"
        eyebrow="Assignments"
        icon={ClipboardTextIcon}
        className="xl:col-start-2 xl:row-start-1"
        value={String(openTasks.length).padStart(2, "0")}
        meta={
          openTasks.length === 1
            ? "Assignment to finish"
            : "Assignments to finish"
        }
        action={{ href: link("assignments"), label: "View assignments" }}
      />
      <SignatureCard
        tone="carbon"
        eyebrow="Active project"
        icon={FolderSimpleIcon}
        className="md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-start-1"
        title={project?.title ?? "No active project"}
        meta={
          project
            ? project.total
              ? `${project.done} of ${project.total} milestones complete`
              : "No milestones yet"
            : "Your mentor will assign one when it's ready."
        }
        progress={
          project?.total
            ? {
                value: project.done,
                max: project.total,
                label: "Project milestones",
              }
            : undefined
        }
        action={{
          href: project
            ? `/intern/projects/${project.id}?enrollment=${enrollment.id}`
            : link("projects"),
          label: project ? "Open workspace" : "View projects",
        }}
      />
      <SectionCard
        title="Your next priorities"
        id="next-priorities"
        className="md:col-span-2 xl:col-start-1 xl:row-start-2"
        action={
          <Link
            href={link("assignments")}
            className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline"
          >
            View all
          </Link>
        }
      >
        <PriorityList
          items={priorities}
          empty="You're all caught up. New lessons and tasks will appear here."
        />
      </SectionCard>
    </>
  );
}

async function AttendanceCard({ choice }: Pick<OverviewProps, "choice">) {
  const db = getDb();
  const { enrollment, batch } = choice;
  const clock = localClock(new Date(), batch.timeZone);
  const live = unresolvedStates.some((state) => state === enrollment.state);
  const inWindow =
    clock.day >= enrollment.startsOn && clock.day <= enrollment.endsOn;
  const [[policy], [today]] = await Promise.all([
    db
      .select()
      .from(attendancePolicies)
      .where(eq(attendancePolicies.batchId, batch.id)),
    db
      .select()
      .from(attendance)
      .where(
        and(
          eq(attendance.enrollmentId, enrollment.id),
          eq(attendance.workDate, clock.day),
        ),
      ),
  ]);
  const canCheckIn = Boolean(
    policy &&
    !today &&
    live &&
    inWindow &&
    workingDay(policy, clock.day) &&
    clock.minute >= policy.openAt &&
    clock.minute < policy.cutoffAt,
  );
  const canCheckOut = Boolean(
    policy?.checkout && today?.checkedInAt && !today.checkedOutAt,
  );

  const attendanceCard = (() => {
    if (today)
      return {
        title:
          today.status === "pending"
            ? "Check-in received"
            : "You're checked in",
        meta: today.checkedInAt
          ? `Checked in ${formatDate(today.checkedInAt, batch.timeZone)} · ${today.status.replaceAll("_", " ")}`
          : today.status.replaceAll("_", " "),
      };
    if (!policy)
      return {
        title: "Schedule coming soon",
        meta: "Your mentor hasn't published the attendance schedule yet.",
      };
    if (!live || !inWindow)
      return {
        title: "No check-in today",
        meta: `Your internship runs ${formatDay(enrollment.startsOn)} to ${formatDay(enrollment.endsOn)}.`,
      };
    if (!workingDay(policy, clock.day))
      return {
        title: "No check-in today",
        meta: "Today isn't a scheduled workday.",
      };
    if (clock.minute < policy.openAt)
      return {
        title: `Check-in opens at ${formatMinute(policy.openAt)}`,
        meta: `Work starts at ${formatMinute(policy.startAt)}.`,
      };
    if (clock.minute >= policy.cutoffAt)
      return {
        title: "Check-in closed for today",
        meta: "If you were working, request an attendance correction.",
      };
    return {
      title: "Check in for today",
      meta: `Open until ${formatMinute(policy.cutoffAt)} · on time until ${formatMinute(policy.graceAt)}`,
    };
  })();

  return (
    <SignatureCard
      tone="lime"
      eyebrow="Daily attendance"
      icon={CalendarCheckIcon}
      title={attendanceCard.title}
      meta={attendanceCard.meta}
      className="md:col-span-2 xl:col-span-1 xl:col-start-3 xl:row-start-2"
      action={
        canCheckIn || canCheckOut
          ? undefined
          : {
              href: `/intern/attendance?enrollment=${enrollment.id}`,
              label: "View attendance",
            }
      }
    >
      {canCheckIn && (
        <div className="mt-auto pt-2">
          <AdmissionForm
            bare
            variant="carbon"
            action={dailyIntern}
            label="Check in now"
          >
            <input type="hidden" name="intent" value="checkin" />
            <input type="hidden" name="enrollment" value={enrollment.id} />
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
            <input type="hidden" name="intent" value="checkout" />
            <input type="hidden" name="enrollment" value={enrollment.id} />
          </AdmissionForm>
        </div>
      )}
    </SignatureCard>
  );
}
