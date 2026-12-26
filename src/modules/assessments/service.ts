import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { formatDate } from "@/lib/dates";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  assessmentAllocations,
  assessmentAttempts,
  assessmentBlueprint,
  assessmentResults,
  assessments,
  batches,
  enrollments,
  internProfiles,
  notification,
  questions,
  workFiles,
  type ExamAnswer,
  type ManualMark,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  applicantChange,
  audit,
  serializeAdmissions,
} from "@/modules/admissions/service";
import { localClock } from "@/modules/daily/attendance";
import {
  ownedEnrollment,
  participating,
  staffChange,
  type DailyDb,
} from "@/modules/daily/scope";

type QuestionInput = Pick<
  typeof questions.$inferInsert,
  "kind" | "prompt" | "choices" | "correctChoice" | "rubric" | "maxMarks"
>;
type AssessmentInput = Pick<
  typeof assessments.$inferInsert,
  | "batchId"
  | "title"
  | "instructions"
  | "opensAt"
  | "closesAt"
  | "duration"
  | "attemptLimit"
  | "passMark"
>;
type Attempt = typeof assessmentAttempts.$inferSelect;

export async function createQuestion(
  db: GradmyDb,
  actor: string,
  batchId: string,
  input: QuestionInput,
  source?: string,
) {
  return staffChange(db, actor, batchId, async (tx) => {
    if (
      input.kind === "mcq" &&
      (input.choices.length < 2 ||
        new Set(input.choices).size !== input.choices.length ||
        input.correctChoice == null ||
        !Number.isInteger(input.correctChoice) ||
        input.correctChoice < 0 ||
        input.correctChoice >= input.choices.length)
    )
      throw new AdmissionError(
        "Write at least two distinct choices and select the correct one.",
      );
    if (input.kind !== "mcq" && !input.rubric)
      throw new AdmissionError("Enter grading guidance for this question.");
    const [base] = source
      ? await tx
          .select()
          .from(questions)
          .where(and(eq(questions.batchId, batchId), eq(questions.id, source)))
      : [];
    if (source && !base)
      throw new AdmissionError("This question is outside the batch.");
    const [latest] = base
      ? await tx
          .select({ version: questions.version })
          .from(questions)
          .where(eq(questions.seriesId, base.seriesId))
          .orderBy(desc(questions.version))
          .limit(1)
      : [];
    const [item] = await tx
      .insert(questions)
      .values({
        ...input,
        choices: input.kind === "mcq" ? input.choices : [],
        correctChoice: input.kind === "mcq" ? input.correctChoice : null,
        batchId,
        createdBy: actor,
        seriesId: base?.seriesId,
        version: (latest?.version ?? 0) + 1,
      })
      .returning();
    await audit(
      tx,
      actor,
      "assessment.question_version_created",
      "assessment_question",
      item.id,
    );
    return item.id;
  });
}

export async function configureAssessment(
  db: GradmyDb,
  actor: string,
  input: AssessmentInput,
  selection: string[],
  enrollmentIds: string[],
  publish: boolean,
  id?: string,
) {
  return staffChange(db, actor, input.batchId, async (tx, batch) => {
    if (
      input.opensAt >= input.closesAt ||
      localClock(input.opensAt, batch.timeZone).day < batch.startsOn ||
      localClock(input.closesAt, batch.timeZone).day > batch.endsOn
    )
      throw new AdmissionError(
        "Choose an assessment window inside the batch dates.",
      );
    if (!selection.length || selection.length !== new Set(selection).size)
      throw new AdmissionError(
        "Select distinct question versions in the intended order.",
      );
    const pool = await tx
      .select()
      .from(questions)
      .where(
        and(eq(questions.batchId, batch.id), inArray(questions.id, selection)),
      );
    if (
      pool.length !== selection.length ||
      new Set(pool.map((x) => x.seriesId)).size !== selection.length
    )
      throw new AdmissionError(
        "Choose one version per question from this batch.",
      );
    const maxMarks = pool.reduce((total, item) => total + item.maxMarks, 0);
    if (input.passMark > maxMarks)
      throw new AdmissionError(
        "Pass marks cannot exceed the assessment total.",
      );
    const filter = id
      ? and(
          eq(assessments.id, id),
          eq(assessments.batchId, batch.id),
          eq(assessments.state, "draft"),
        )
      : undefined;
    const state = publish ? "published" : "draft";
    const [saved] = id
      ? await tx
          .update(assessments)
          .set({ ...input, maxMarks, state })
          .where(filter)
          .returning()
      : await tx
          .insert(assessments)
          .values({ ...input, maxMarks, state })
          .returning();
    if (!saved)
      throw new AdmissionError("Only a draft in this batch can be edited.");
    if (id)
      await tx
        .delete(assessmentBlueprint)
        .where(eq(assessmentBlueprint.assessmentId, id));
    await tx.insert(assessmentBlueprint).values(
      selection.map((questionId, index) => ({
        assessmentId: saved.id,
        questionId,
        position: index + 1,
      })),
    );
    if (publish) {
      const selected = [...new Set(enrollmentIds)];
      const roster = await tx
        .select({ enrollmentId: enrollments.id, userId: internProfiles.userId })
        .from(enrollments)
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(
          and(
            eq(enrollments.batchId, batch.id),
            inArray(enrollments.state, participating),
            lte(
              enrollments.startsOn,
              localClock(input.opensAt, batch.timeZone).day,
            ),
            sql`${enrollments.endsOn} >= ${localClock(input.closesAt, batch.timeZone).day}::date`,
            selected.length ? inArray(enrollments.id, selected) : undefined,
          ),
        );
      if (
        !roster.length ||
        (selected.length && roster.length !== selected.length)
      )
        throw new AdmissionError(
          "Select eligible enrollments in the assessment window.",
        );
      await tx.insert(assessmentAllocations).values(
        roster.map((x) => ({
          assessmentId: saved.id,
          enrollmentId: x.enrollmentId,
        })),
      );
      await tx.insert(notification).values(
        roster.map((x) => ({
          userId: x.userId,
          title: "New assessment scheduled",
          body:
            saved.title +
            " · Closes " +
            formatDate(saved.closesAt, batch.timeZone),
        })),
      );
    }
    await audit(
      tx,
      actor,
      publish ? "assessment.published" : "assessment.drafted",
      "assessment",
      saved.id,
    );
    return saved.id;
  });
}

async function blueprint(db: DailyDb, assessmentId: string) {
  return db
    .select({ item: questions })
    .from(assessmentBlueprint)
    .innerJoin(questions, eq(questions.id, assessmentBlueprint.questionId))
    .where(eq(assessmentBlueprint.assessmentId, assessmentId))
    .orderBy(asc(assessmentBlueprint.position));
}
export async function internQuestions(db: DailyDb, assessmentId: string) {
  return db
    .select({
      id: questions.id,
      kind: questions.kind,
      prompt: questions.prompt,
      choices: questions.choices,
      maxMarks: questions.maxMarks,
    })
    .from(assessmentBlueprint)
    .innerJoin(questions, eq(questions.id, assessmentBlueprint.questionId))
    .where(eq(assessmentBlueprint.assessmentId, assessmentId))
    .orderBy(asc(assessmentBlueprint.position));
}

export async function examScope(
  db: DailyDb,
  actor: string,
  allocationId: string,
) {
  const [row] = await db
    .select({ allocation: assessmentAllocations, assessment: assessments })
    .from(assessmentAllocations)
    .innerJoin(
      assessments,
      eq(assessments.id, assessmentAllocations.assessmentId),
    )
    .where(
      and(
        eq(assessmentAllocations.id, allocationId),
        inArray(assessments.state, ["published", "archived"]),
      ),
    );
  if (!row) throw new AdmissionError("Assessment is unavailable.");
  const owned = await ownedEnrollment(db, actor, row.allocation.enrollmentId);
  return { ...row, ...owned };
}
export function eligibleExam(
  { assessment, batch, enrollment }: Awaited<ReturnType<typeof examScope>>,
  now: Date,
) {
  const day = localClock(now, batch.timeZone).day;
  return (
    assessment.batchId === batch.id &&
    assessment.state === "published" &&
    assessment.opensAt <= now &&
    assessment.closesAt > now &&
    participating.some((status) => status === enrollment.state) &&
    enrollment.startsOn <= day &&
    enrollment.endsOn >= day
  );
}

async function endAttempt(
  tx: GradmyTransaction,
  attempt: Attempt,
  assessmentId: string,
  answers: Attempt["answers"],
  now: Date,
  expired: boolean,
  actor?: string,
) {
  const items = await blueprint(tx, assessmentId);
  const objective = items.reduce(
    (marks, { item }) =>
      marks +
      (item.kind === "mcq" &&
      answers[item.id]?.value === String(item.correctChoice)
        ? item.maxMarks
        : 0),
    0,
  );
  const endedAt = expired ? attempt.deadline : now;
  const [result] = await tx
    .update(assessmentAttempts)
    .set({
      state: expired ? "expired" : "submitted",
      endedAt,
      answers,
      objectiveMarks: objective,
      answerVersion: attempt.answerVersion + 1,
    })
    .where(eq(assessmentAttempts.id, attempt.id))
    .returning();
  if (actor)
    await audit(
      tx,
      actor,
      expired ? "assessment.expired" : "assessment.submitted",
      "assessment_attempt",
      attempt.id,
    );
  const [scope] = await tx
    .select({ mentor: batches.mentorId, title: assessments.title })
    .from(assessments)
    .innerJoin(batches, eq(batches.id, assessments.batchId))
    .where(eq(assessments.id, assessmentId));
  if (scope.mentor)
    await tx.insert(notification).values({
      userId: scope.mentor,
      title: "Assessment ready for grading",
      body: scope.title,
    });
  return result;
}

export async function startExam(
  db: GradmyDb,
  actor: string,
  id: string,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const scope = await examScope(tx, actor, id);
    const [latest] = await tx
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.allocationId, id))
      .orderBy(desc(assessmentAttempts.number))
      .limit(1);
    if (latest?.state === "in_progress") {
      if (latest.deadline <= now)
        await endAttempt(
          tx,
          latest,
          scope.assessment.id,
          latest.answers,
          now,
          true,
          actor,
        );
      else if (eligibleExam(scope, now)) return latest.id;
    }
    const eligible = eligibleExam(scope, now);
    const number = (latest?.number ?? 0) + 1;
    if (
      latest?.state === "in_progress" &&
      latest.deadline <= now &&
      (!eligible || number > scope.assessment.attemptLimit)
    )
      return latest.id;
    if (!eligible)
      throw new AdmissionError(
        "This assessment is outside its availability window.",
      );
    if (number > scope.assessment.attemptLimit)
      throw new AdmissionError("You have used all allotted attempts.");
    const deadline = new Date(
      Math.min(
        scope.assessment.closesAt.getTime(),
        now.getTime() + scope.assessment.duration * 60000,
      ),
    );
    const [attempt] = await tx
      .insert(assessmentAttempts)
      .values({ allocationId: id, number, deadline, createdAt: now })
      .returning();
    await audit(
      tx,
      actor,
      "assessment.started",
      "assessment_attempt",
      attempt.id,
    );
    return attempt.id;
  });
}

export async function saveExam(
  db: GradmyDb,
  actor: string,
  id: string,
  answers: Record<string, ExamAnswer>,
  expectedVersion: number,
  submit: boolean,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const [attempt] = await tx
      .select()
      .from(assessmentAttempts)
      .where(eq(assessmentAttempts.id, id));
    if (!attempt) throw new AdmissionError("Assessment attempt unavailable.");
    const scope = await examScope(tx, actor, attempt.allocationId);
    if (attempt.state !== "in_progress") return attempt;
    if (now >= attempt.deadline)
      return endAttempt(
        tx,
        attempt,
        scope.assessment.id,
        attempt.answers,
        now,
        true,
        actor,
      );
    if (!eligibleExam(scope, now))
      throw new AdmissionError("This assessment is unavailable to update.");
    if (attempt.answerVersion !== expectedVersion)
      throw new AdmissionError(
        "This attempt changed in another tab. Reload to continue.",
      );
    const items = await blueprint(tx, scope.assessment.id);
    const byId = new Map(items.map(({ item }) => [item.id, item]));
    const fileIds: string[] = [];
    for (const [key, answer] of Object.entries(answers)) {
      const item = byId.get(key);
      if (
        !item ||
        answer.value.length > 12000 ||
        (item.kind === "mcq" &&
          answer.value !== "" &&
          !item.choices.some((_, i) => String(i) === answer.value)) ||
        (answer.fileId && item.kind !== "coding" && item.kind !== "practical")
      )
        throw new AdmissionError(
          "One or more answers do not match the assessment.",
        );
      if (answer.fileId) fileIds.push(answer.fileId);
    }
    if (fileIds.length) {
      const allowed = await tx
        .select({ id: workFiles.id })
        .from(workFiles)
        .where(
          and(
            eq(workFiles.attemptId, id),
            eq(workFiles.status, "clean"),
            inArray(workFiles.id, [...new Set(fileIds)]),
          ),
        );
      if (allowed.length !== new Set(fileIds).size)
        throw new AdmissionError("Use a clean upload from this attempt.");
    }
    if (submit)
      return endAttempt(
        tx,
        attempt,
        scope.assessment.id,
        answers,
        now,
        false,
        actor,
      );
    const [saved] = await tx
      .update(assessmentAttempts)
      .set({ answers, answerVersion: attempt.answerVersion + 1 })
      .where(eq(assessmentAttempts.id, id))
      .returning();
    return saved;
  });
}

export async function finalizeExams(db: GradmyDb, now = new Date()) {
  return db.transaction(async (tx) => {
    await serializeAdmissions(tx);
    const rows = await tx
      .select({
        attempt: assessmentAttempts,
        assessmentId: assessmentAllocations.assessmentId,
      })
      .from(assessmentAttempts)
      .innerJoin(
        assessmentAllocations,
        eq(assessmentAllocations.id, assessmentAttempts.allocationId),
      )
      .where(
        and(
          eq(assessmentAttempts.state, "in_progress"),
          lte(assessmentAttempts.deadline, now),
        ),
      )
      .orderBy(asc(assessmentAttempts.deadline))
      .limit(50);
    for (const row of rows)
      await endAttempt(
        tx,
        row.attempt,
        row.assessmentId,
        row.attempt.answers,
        now,
        true,
      );
    return { expired: rows.length };
  });
}

export async function gradeExam(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
  manual: ManualMark[],
  feedback: string,
  publish: boolean,
) {
  return staffChange(db, actor, batchId, async (tx) => {
    const [row] = await tx
      .select({
        attempt: assessmentAttempts,
        assessment: assessments,
        recipient: internProfiles.userId,
      })
      .from(assessmentAttempts)
      .innerJoin(
        assessmentAllocations,
        eq(assessmentAllocations.id, assessmentAttempts.allocationId),
      )
      .innerJoin(
        assessments,
        eq(assessments.id, assessmentAllocations.assessmentId),
      )
      .innerJoin(
        enrollments,
        eq(enrollments.id, assessmentAllocations.enrollmentId),
      )
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .where(
        and(eq(assessmentAttempts.id, id), eq(assessments.batchId, batchId)),
      );
    if (
      !row ||
      row.attempt.state === "in_progress" ||
      row.attempt.objectiveMarks === null
    )
      throw new AdmissionError("This attempt is unavailable for grading.");
    const items = (await blueprint(tx, row.assessment.id))
      .map((x) => x.item)
      .filter((x) => x.kind !== "mcq");
    const byId = new Map(items.map((x) => [x.id, x]));
    if (
      manual.length !== new Set(manual.map((x) => x.questionId)).size ||
      (publish && manual.length !== items.length) ||
      manual.some(
        (x) =>
          !byId.has(x.questionId) ||
          !Number.isInteger(x.marks) ||
          x.marks < 0 ||
          x.marks > byId.get(x.questionId)!.maxMarks,
      )
    )
      throw new AdmissionError(
        "Enter marks within range for each manually graded question.",
      );
    const total =
      row.attempt.objectiveMarks +
      manual.reduce((marks, x) => marks + x.marks, 0);
    const now = new Date();
    const values = {
      reviewerId: actor,
      manual,
      feedback,
      total,
      publishedAt: publish ? now : null,
      updatedAt: now,
    };
    const saved = await tx
      .insert(assessmentResults)
      .values({ attemptId: id, ...values })
      .onConflictDoUpdate({
        target: assessmentResults.attemptId,
        set: values,
        setWhere: sql`${assessmentResults.publishedAt} is null`,
      })
      .returning();
    if (!saved.length)
      throw new AdmissionError("A published result is locked.");
    if (publish) {
      await tx.insert(notification).values({
        userId: row.recipient,
        title: "Assessment result published",
        body: row.assessment.title,
      });
      await audit(
        tx,
        actor,
        "assessment.result_published",
        "assessment_attempt",
        id,
      );
    }
  });
}
