import { and, asc, desc, eq, isNull } from "drizzle-orm";
import type { GradmyDb } from "@/db/runtime";
import {
  attendancePolicies,
  batches,
  courses,
  curriculumVersions,
  lessonCompletions,
  lessons,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  audit,
} from "@/modules/admissions/service";
import { addDays, localClock } from "./attendance";
import { ownedEnrollment, participating, staffChange } from "./scope";

type Content = Omit<
  typeof lessons.$inferInsert,
  "id" | "curriculumId" | "resourceId"
>;
export function lessonOpen(
  start: string,
  releaseDay: number,
  offset: number,
  today: string,
) {
  return addDays(start, Math.max(0, releaseDay + offset)) <= today;
}

export async function newDraft(
  db: GradmyDb,
  actor: string,
  courseId: string,
  batchId?: string,
  sourceId?: string,
) {
  const run = async (
    tx: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
    copyId = sourceId,
  ) => {
    const [course] = await tx
      .select()
      .from(courses)
      .where(eq(courses.id, courseId));
    if (!course) throw new AdmissionError("Course unavailable.");
    const [draft] = await tx
      .select()
      .from(curriculumVersions)
      .where(
        and(
          eq(curriculumVersions.courseId, courseId),
          isNull(curriculumVersions.publishedAt),
        ),
      )
      .orderBy(desc(curriculumVersions.version))
      .limit(1);
    if (draft) return draft.id;
    const [latest] = await tx
      .select()
      .from(curriculumVersions)
      .where(eq(curriculumVersions.courseId, courseId))
      .orderBy(desc(curriculumVersions.version))
      .limit(1);
    const [source] = copyId
      ? await tx
          .select()
          .from(curriculumVersions)
          .where(
            and(
              eq(curriculumVersions.id, copyId),
              eq(curriculumVersions.courseId, courseId),
            ),
          )
      : [latest];
    if (copyId && !source?.publishedAt)
      throw new AdmissionError(
        "Choose a published source version from this course.",
      );
    const [copy] = await tx
      .insert(curriculumVersions)
      .values({
        courseId,
        version: (latest?.version ?? 0) + 1,
        overview: source?.overview ?? course.objectives,
      })
      .returning();
    if (source) {
      const rows = await tx
        .select()
        .from(lessons)
        .where(eq(lessons.curriculumId, source.id));
      if (rows.length)
        await tx.insert(lessons).values(
          rows.map(({ id, ...fields }) => {
            void id;
            return { ...fields, curriculumId: copy.id };
          }),
        );
    }
    await audit(tx, actor, "curriculum.drafted", "curriculum", copy.id);
    return copy.id;
  };
  return batchId
    ? staffChange(db, actor, batchId, async (tx, batch) => {
        if (
          batch.courseId !== courseId ||
          (sourceId && sourceId !== batch.curriculumId)
        )
          throw new AdmissionError(
            "This course or version is outside your batch.",
          );
        return run(tx, sourceId ?? batch.curriculumId ?? undefined);
      })
    : adminChange(db, actor, (tx) => run(tx));
}

export async function saveLesson(
  db: GradmyDb,
  actor: string,
  versionId: string,
  input: Content | null,
  lessonId?: string,
  batchId?: string,
) {
  const run = async (
    tx: Parameters<Parameters<GradmyDb["transaction"]>[0]>[0],
    courseId?: string,
  ) => {
    const [version] = await tx
      .select()
      .from(curriculumVersions)
      .where(eq(curriculumVersions.id, versionId));
    if (
      !version ||
      version.publishedAt ||
      (courseId && version.courseId !== courseId)
    )
      throw new AdmissionError("Only a draft in your course can be edited.");
    if (lessonId) {
      const filter = and(
        eq(lessons.id, lessonId),
        eq(lessons.curriculumId, version.id),
      );
      if (input) await tx.update(lessons).set(input).where(filter);
      else await tx.delete(lessons).where(filter);
    } else if (input) {
      await tx.insert(lessons).values({ ...input, curriculumId: versionId });
    }
    await audit(tx, actor, "curriculum.lesson_edited", "curriculum", versionId);
  };
  return batchId
    ? staffChange(db, actor, batchId, (tx, batch) => run(tx, batch.courseId))
    : adminChange(db, actor, run);
}
export async function publishCurriculum(
  db: GradmyDb,
  actor: string,
  versionId: string,
  overview: string,
) {
  return adminChange(db, actor, async (tx) => {
    const [draft] = await tx
      .select()
      .from(curriculumVersions)
      .where(
        and(
          eq(curriculumVersions.id, versionId),
          isNull(curriculumVersions.publishedAt),
        ),
      );
    if (!draft) throw new AdmissionError("Choose an unpublished draft.");
    const [item] = await tx
      .select({ id: lessons.id })
      .from(lessons)
      .where(eq(lessons.curriculumId, draft.id))
      .limit(1);
    if (!item)
      throw new AdmissionError("Add at least one lesson before publishing.");
    await tx
      .update(curriculumVersions)
      .set({ overview, publishedAt: new Date() })
      .where(eq(curriculumVersions.id, versionId));
    await audit(tx, actor, "curriculum.published", "curriculum", versionId);
  });
}
export async function readLearning(
  db: GradmyDb,
  actor: string,
  enrollmentId: string,
) {
  const owned = await ownedEnrollment(db, actor, enrollmentId);
  const [version] = await db
    .select()
    .from(curriculumVersions)
    .where(eq(curriculumVersions.id, owned.enrollment.curriculumId));
  if (!version?.publishedAt)
    throw new AdmissionError("Curriculum is unavailable.");
  const [[policy], items, completed] = await Promise.all([
    db
      .select({ releaseOffset: attendancePolicies.releaseOffset })
      .from(attendancePolicies)
      .where(eq(attendancePolicies.batchId, owned.batch.id)),
    db
      .select()
      .from(lessons)
      .where(eq(lessons.curriculumId, version.id))
      .orderBy(
        asc(lessons.week),
        asc(lessons.day),
        asc(lessons.position),
        asc(lessons.id),
      ),
    db
      .select({ id: lessonCompletions.lessonId })
      .from(lessonCompletions)
      .where(eq(lessonCompletions.enrollmentId, enrollmentId)),
  ]);
  const today = localClock(new Date(), owned.batch.timeZone).day;
  const done = new Set(completed.map((x) => x.id));
  return {
    owned,
    version,
    lessons: items.map((item) => {
      const released = lessonOpen(
        owned.enrollment.startsOn,
        item.releaseDay,
        policy?.releaseOffset ?? 0,
        today,
      );
      return {
        ...item,
        body: released ? item.body : null,
        resourceUrl: released ? item.resourceUrl : null,
        objectives: released ? item.objectives : null,
        resourceId: released ? item.resourceId : null,
        released,
        done: done.has(item.id),
      };
    }),
  };
}
export async function completeLesson(
  db: GradmyDb,
  actor: string,
  enrollmentId: string,
  lessonId: string,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const { batch, enrollment } = await ownedEnrollment(
      tx,
      actor,
      enrollmentId,
    );
    const [[item], [policy]] = await Promise.all([
      tx
        .select({
          id: lessons.id,
          releaseDay: lessons.releaseDay,
          publishedAt: curriculumVersions.publishedAt,
        })
        .from(lessons)
        .innerJoin(
          curriculumVersions,
          eq(curriculumVersions.id, lessons.curriculumId),
        )
        .where(
          and(
            eq(lessons.id, lessonId),
            eq(lessons.curriculumId, enrollment.curriculumId),
          ),
        ),
      tx
        .select({ releaseOffset: attendancePolicies.releaseOffset })
        .from(attendancePolicies)
        .where(eq(attendancePolicies.batchId, batch.id)),
    ]);
    const today = localClock(now, batch.timeZone).day;
    if (
      !item?.publishedAt ||
      !lessonOpen(
        enrollment.startsOn,
        item.releaseDay,
        policy?.releaseOffset ?? 0,
        today,
      ) ||
      !participating.some((x) => x === enrollment.state) ||
      today < enrollment.startsOn ||
      today > enrollment.endsOn
    )
      throw new AdmissionError("This lesson is unavailable for completion.");
    await tx
      .insert(lessonCompletions)
      .values({ enrollmentId, lessonId })
      .onConflictDoNothing();
  });
}
export async function assignedBatchIds(
  db: GradmyDb,
  actor: string,
  isAdmin: boolean,
) {
  return db
    .select({
      id: batches.id,
      label: batches.label,
      timeZone: batches.timeZone,
      courseId: batches.courseId,
      curriculumId: batches.curriculumId,
    })
    .from(batches)
    .where(isAdmin ? undefined : eq(batches.mentorId, actor))
    .orderBy(asc(batches.label))
    .limit(200);
}
