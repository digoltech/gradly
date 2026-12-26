import { and, asc, desc, eq, isNotNull, lte, ne } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  allocations,
  assessmentAllocations,
  assessmentAttempts,
  assessmentResults,
  assessments,
  assignmentAttempts,
  assignmentReviews,
  assignments,
  attendance,
  attendancePolicies,
  batches,
  courseRubrics,
  courses,
  enrollments,
  internProfiles,
  lessonCompletions,
  lessons,
  notification,
  projectAttempts,
  projectEvaluations,
  projectMembers,
  projects,
  projectTemplates,
  scorecards,
  scoreCategories,
  weeklyFeedback,
  type EligibilityRules,
  type ScoreCategory,
  type ScoreComponent,
  type ScoreSource,
  type Weights,
} from "@/db/schema";
import { AdmissionError, unresolvedStates } from "@/modules/admissions/rules";
import { adminChange, audit } from "@/modules/admissions/service";
import { addDays, localClock, workingDay } from "@/modules/daily/attendance";
import { staffChange, type DailyDb } from "@/modules/daily/scope";

export async function enrollmentRecord(db: DailyDb, id: string) {
  const [record] = await db
    .select({
      enrollment: enrollments,
      batch: batches,
      profile: internProfiles,
      course: courses,
    })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(eq(enrollments.id, id));
  if (!record) throw new AdmissionError("Enrollment unavailable.");
  return record;
}
type EnrollmentRecord = Awaited<ReturnType<typeof enrollmentRecord>>;
export const ongoing = (state: EnrollmentRecord["enrollment"]["state"]) =>
  unresolvedStates.some((item) => item === state);

export async function publishRubric(
  db: GradmyDb,
  actor: string,
  courseId: string,
  weights: Weights,
  rules: EligibilityRules,
) {
  return adminChange(db, actor, async (tx) => {
    const [course] = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, courseId));
    if (!course) throw new AdmissionError("Course unavailable.");
    if (
      scoreCategories.some(
        (category) =>
          !Number.isInteger(weights[category]) ||
          weights[category] < 0 ||
          weights[category] > 100,
      ) ||
      scoreCategories.reduce((sum, key) => sum + weights[key], 0) !== 100 ||
      !Number.isInteger(rules.attendance) ||
      rules.attendance < 0 ||
      rules.attendance > 100
    )
      throw new AdmissionError(
        "Use whole-number weights totaling 100 and a valid attendance threshold.",
      );
    const current = await latestRubric(tx, courseId);
    const [row] = await tx
      .insert(courseRubrics)
      .values({
        courseId,
        version: (current?.version ?? 0) + 1,
        authorId: actor,
        weights,
        rules,
      })
      .returning();
    await audit(
      tx,
      actor,
      "performance.rubric_published",
      "course_rubric",
      row.id,
    );
    return row;
  });
}
export async function latestRubric(db: DailyDb, courseId: string) {
  const [row] = await db
    .select()
    .from(courseRubrics)
    .where(eq(courseRubrics.courseId, courseId))
    .orderBy(desc(courseRubrics.version))
    .limit(1);
  return row;
}
export async function addFeedback(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
  values: {
    weekOf: string;
    conduct: number | null;
    strengths: string;
    improvements: string;
    actions: string;
    privateNote: string;
  },
  now = new Date(),
) {
  return staffChange(db, actor, batchId, async (tx) => {
    const { enrollment, profile, batch } = await enrollmentRecord(tx, id);
    if (enrollment.batchId !== batchId || !ongoing(enrollment.state))
      throw new AdmissionError("Choose an ongoing enrollment in this batch.");
    if (
      values.weekOf < enrollment.startsOn ||
      values.weekOf > enrollment.endsOn ||
      values.weekOf > localClock(now, batch.timeZone).day
    )
      throw new AdmissionError(
        "Choose a feedback date in the enrollment through today.",
      );
    if (
      values.conduct !== null &&
      (!Number.isInteger(values.conduct) ||
        values.conduct < 0 ||
        values.conduct > 100)
    )
      throw new AdmissionError("Conduct marks must be between 0 and 100.");
    const [row] = await tx
      .insert(weeklyFeedback)
      .values({ ...values, enrollmentId: id, authorId: actor })
      .returning();
    await tx.insert(notification).values({
      userId: profile.userId,
      title: "New mentor feedback",
      body: "Open Performance to read your feedback.",
    });
    await audit(
      tx,
      actor,
      "performance.feedback_added",
      "weekly_feedback",
      row.id,
    );
    return row.id;
  });
}

export function summarize(
  category: ScoreCategory,
  weight: number,
  expected: number,
  sources: ScoreSource[],
): ScoreComponent {
  const possible = sources.reduce((sum, s) => sum + s.possible, 0);
  return {
    category,
    weight,
    expected,
    finalized: sources.length,
    sources,
    percent: possible
      ? Math.round(
          (sources.reduce((sum, s) => sum + s.earned, 0) * 10000) / possible,
        ) / 100
      : null,
  };
}

export async function performanceEvidence(
  db: DailyDb,
  record: EnrollmentRecord,
  now = new Date(),
) {
  const { enrollment, batch } = record,
    id = enrollment.id,
    clock = localClock(now, batch.timeZone),
    today = clock.day;
  const [rubric, workDays, policies, lessonRows, tasks, exams, work, feedback] =
    await Promise.all([
      latestRubric(db, batch.courseId),
      db
        .select({
          id: attendance.id,
          status: attendance.status,
          day: attendance.workDate,
        })
        .from(attendance)
        .where(
          and(eq(attendance.enrollmentId, id), lte(attendance.workDate, today)),
        )
        .orderBy(asc(attendance.workDate)),
      db
        .select()
        .from(attendancePolicies)
        .where(eq(attendancePolicies.batchId, batch.id)),
      db
        .select({ id: lessons.id, done: lessonCompletions.lessonId })
        .from(lessons)
        .leftJoin(
          lessonCompletions,
          and(
            eq(lessonCompletions.lessonId, lessons.id),
            eq(lessonCompletions.enrollmentId, id),
          ),
        )
        .where(
          and(
            eq(lessons.curriculumId, enrollment.curriculumId),
            eq(lessons.required, true),
          ),
        ),
      db
        .select({
          id: allocations.id,
          status: allocations.status,
          max: assignments.maxMarks,
          attempt: assignmentAttempts.id,
          grade: assignmentReviews.marks,
        })
        .from(allocations)
        .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
        .leftJoin(
          assignmentAttempts,
          eq(assignmentAttempts.allocationId, allocations.id),
        )
        .leftJoin(
          assignmentReviews,
          and(
            eq(assignmentReviews.attemptId, assignmentAttempts.id),
            isNotNull(assignmentReviews.publishedAt),
            eq(assignmentReviews.revision, false),
          ),
        )
        .where(eq(allocations.enrollmentId, id))
        .orderBy(asc(allocations.id), desc(assignmentAttempts.number)),
      db
        .select({
          id: assessmentAllocations.id,
          max: assessments.maxMarks,
          attempt: assessmentAttempts.id,
          grade: assessmentResults.total,
        })
        .from(assessmentAllocations)
        .innerJoin(
          assessments,
          eq(assessments.id, assessmentAllocations.assessmentId),
        )
        .leftJoin(
          assessmentAttempts,
          eq(assessmentAttempts.allocationId, assessmentAllocations.id),
        )
        .leftJoin(
          assessmentResults,
          and(
            eq(assessmentResults.attemptId, assessmentAttempts.id),
            isNotNull(assessmentResults.publishedAt),
          ),
        )
        .where(eq(assessmentAllocations.enrollmentId, id))
        .orderBy(
          asc(assessmentAllocations.id),
          desc(assessmentResults.total),
          desc(assessmentAttempts.number),
        ),
      db
        .select({
          id: projects.id,
          state: projects.state,
          rubric: projectTemplates.rubric,
          attempt: projectAttempts.id,
          marks: projectEvaluations.marks,
          contributions: projectEvaluations.contributions,
        })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .innerJoin(
          projectTemplates,
          eq(projectTemplates.id, projects.templateId),
        )
        .leftJoin(projectAttempts, eq(projectAttempts.projectId, projects.id))
        .leftJoin(
          projectEvaluations,
          and(
            eq(projectEvaluations.attemptId, projectAttempts.id),
            isNotNull(projectEvaluations.publishedAt),
          ),
        )
        .where(
          and(eq(projectMembers.enrollmentId, id), ne(projects.state, "draft")),
        )
        .orderBy(asc(projects.id), desc(projectAttempts.number)),
      db
        .selectDistinctOn([weeklyFeedback.weekOf], {
          id: weeklyFeedback.id,
          conduct: weeklyFeedback.conduct,
        })
        .from(weeklyFeedback)
        .where(eq(weeklyFeedback.enrollmentId, id))
        .orderBy(
          asc(weeklyFeedback.weekOf),
          desc(weeklyFeedback.createdAt),
          desc(weeklyFeedback.id),
        ),
    ]);
  const knownWork = workDays.filter(
    (day) => day.day >= enrollment.startsOn && day.day <= enrollment.endsOn,
  );
  const actionable = knownWork.filter((day) => day.status !== "leave");
  const source: Record<ScoreCategory, ScoreSource[]> = {
    attendance: actionable
      .filter((day) => day.status !== "pending")
      .map((day) => ({
        id: day.id,
        earned: day.status === "absent" ? 0 : 1,
        possible: 1,
      })),
    assignments: [],
    assessments: [],
    projects: [],
    conduct: feedback.flatMap((item) =>
      item.conduct === null
        ? []
        : [{ id: item.id, earned: item.conduct, possible: 100 }],
    ),
  };
  for (const row of new Map(
    tasks
      .slice()
      .reverse()
      .map((row) => [row.id, row]),
  ).values()) {
    if (row.status === "accepted" && row.attempt && row.grade !== null)
      source.assignments.push({
        id: row.attempt,
        earned: row.grade,
        possible: row.max,
      });
  }
  const best = new Map<string, ScoreSource>();
  for (const row of exams) {
    if (row.grade === null || !row.attempt) continue;
    if (!best.has(row.id) || best.get(row.id)!.earned < row.grade)
      best.set(row.id, {
        id: row.attempt,
        earned: row.grade,
        possible: row.max,
      });
  }
  source.assessments = [...best.values()];
  for (const row of new Map(
    work
      .slice()
      .reverse()
      .map((row) => [row.id, row]),
  ).values()) {
    const individual = row.contributions?.find(
      (item) => item.enrollmentId === id,
    );
    if (
      inArrayComplete(row.state) &&
      row.attempt &&
      row.marks !== null &&
      individual
    )
      source.projects.push({
        id: row.attempt,
        earned: individual.points,
        possible: row.rubric.reduce((sum, item) => sum + item.max, 0),
      });
  }
  const policy = policies[0];
  const byDate = new Map(knownWork.map((row) => [row.day, row.status]));
  let scheduled = 0;
  if (policy && (rubric?.weights.attendance || rubric?.rules.attendance)) {
    const cutoff = clock.minute >= policy.cutoffAt ? today : addDays(today, -1);
    const first =
      policy.effectiveOn > enrollment.startsOn
        ? policy.effectiveOn
        : enrollment.startsOn;
    const last = cutoff < enrollment.endsOn ? cutoff : enrollment.endsOn;
    for (let date = first; date <= last; date = addDays(date, 1))
      if (workingDay(policy, date) && byDate.get(date) !== "leave") scheduled++;
  }
  const expected = {
    attendance: Math.max(actionable.length, scheduled),
    assignments: new Set(tasks.map((x) => x.id)).size,
    assessments: new Set(exams.map((x) => x.id)).size,
    projects: new Set(work.map((x) => x.id)).size,
    conduct: source.conduct.length,
  };
  const components = scoreCategories.map((category) =>
    summarize(
      category,
      rubric?.weights[category] ?? 0,
      expected[category],
      source[category],
    ),
  );
  const applicable = components.filter((x) => x.weight > 0);
  const overallBps =
    rubric &&
    applicable.every((x) => x.percent !== null && x.finalized === x.expected)
      ? Math.round(
          applicable.reduce(
            (acc, entry) => acc + entry.weight * entry.percent!,
            0,
          ),
        )
      : null;
  const requiredLessons = {
    total: lessonRows.length,
    completed: lessonRows.filter((row) => row.done).length,
  };
  const blockers: string[] = [];
  if (!rubric) blockers.push("Publish a course rubric and completion policy.");
  else {
    const rules = rubric.rules;
    if (rules.curriculum && requiredLessons.completed !== requiredLessons.total)
      blockers.push("Complete the required lessons.");
    if (rules.attendance > 0) {
      const status = components[0];
      if (
        !policy ||
        !policy.finalizedThrough ||
        policy.finalizedThrough < enrollment.endsOn
      )
        blockers.push("Finalize attendance through the enrollment end date.");
      if (policy && status.finalized !== status.expected)
        blockers.push("Resolve missing or pending attendance records.");
      if (status.percent === null || status.percent < rules.attendance)
        blockers.push(
          "Meet the " + rules.attendance + "% finalized attendance threshold.",
        );
    }
    for (const component of components.filter((x) =>
      ["assignments", "assessments", "projects"].includes(x.category),
    )) {
      const category = component.category as
        "assignments" | "assessments" | "projects";
      if (
        rules[category] &&
        (!component.expected || component.expected !== component.finalized)
      )
        blockers.push("Finalize required " + category + ".");
    }
    if (rules.feedback && !feedback.length)
      blockers.push("Record mentor feedback.");
    if (overallBps === null)
      blockers.push("Finalize evidence for all weighted score categories.");
  }
  return { rubric, components, overallBps, requiredLessons, blockers };
}
function inArrayComplete(state: string) {
  return state === "completed" || state === "archived";
}

export async function insertScorecard(
  tx: GradmyTransaction,
  actor: string,
  id: string,
  data: Awaited<ReturnType<typeof performanceEvidence>>,
) {
  if (!data.rubric) throw new AdmissionError("Publish a course rubric first.");
  const [latest] = await tx
    .select({ version: scorecards.version })
    .from(scorecards)
    .where(eq(scorecards.enrollmentId, id))
    .orderBy(desc(scorecards.version))
    .limit(1);
  const [row] = await tx
    .insert(scorecards)
    .values({
      enrollmentId: id,
      rubricId: data.rubric.id,
      authorId: actor,
      version: (latest?.version ?? 0) + 1,
      components: data.components,
      overallBps: data.overallBps,
    })
    .returning();
  await audit(tx, actor, "performance.snapshot_published", "scorecard", row.id);
  return row;
}
export async function publishScorecard(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
) {
  return staffChange(db, actor, batchId, async (tx) => {
    const record = await enrollmentRecord(tx, id);
    if (
      record.enrollment.batchId !== batchId ||
      !ongoing(record.enrollment.state)
    )
      throw new AdmissionError("Choose an ongoing enrollment in this batch.");
    const data = await performanceEvidence(tx, record);
    const scorecard = await insertScorecard(tx, actor, id, data);
    await tx.insert(notification).values({
      userId: record.profile.userId,
      title: "Scorecard published",
      body: "Open Performance to view your scorecard.",
    });
    return scorecard;
  });
}
