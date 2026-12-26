import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { GradmyDb } from "@/db/runtime";
import {
  batches,
  completionDecisions,
  enrollmentEvents,
  enrollments,
  hiringHistory,
  internReflections,
  notification,
  recommendations,
} from "@/db/schema";
import { AdmissionError, unresolvedStates } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  audit,
} from "@/modules/admissions/service";
import { localClock } from "@/modules/daily/attendance";
import {
  ownedEnrollment,
  staffChange,
  type DailyDb,
} from "@/modules/daily/scope";
import {
  enrollmentRecord,
  insertScorecard,
  ongoing,
  performanceEvidence,
} from "./performance";

export async function latestRecommendation(db: DailyDb, id: string) {
  const [row] = await db
    .select()
    .from(recommendations)
    .where(eq(recommendations.enrollmentId, id))
    .orderBy(desc(recommendations.createdAt), desc(recommendations.id))
    .limit(1);
  return row;
}

export async function recommend(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
  values: {
    kind: typeof recommendations.$inferSelect.kind;
    feedback: string;
    privateNote: string;
  },
) {
  return staffChange(db, actor, batchId, async (tx, batch) => {
    const { enrollment } = await enrollmentRecord(tx, id);
    if (
      batch.mentorId !== actor ||
      enrollment.batchId !== batchId ||
      !ongoing(enrollment.state)
    )
      throw new AdmissionError(
        "The assigned mentor can recommend a decision for an ongoing enrollment.",
      );
    const [row] = await tx
      .insert(recommendations)
      .values({ ...values, authorId: actor, enrollmentId: id })
      .returning();
    await audit(
      tx,
      actor,
      "completion.recommended",
      "completion_recommendation",
      row.id,
    );
    return row;
  });
}
export async function submitReflection(
  db: GradmyDb,
  actor: string,
  id: string,
  body: string,
) {
  return applicantChange(db, actor, async (tx) => {
    const { enrollment } = await ownedEnrollment(tx, actor, id);
    if (!ongoing(enrollment.state))
      throw new AdmissionError("The enrollment is closed for feedback.");
    const inserted = await tx
      .insert(internReflections)
      .values({ enrollmentId: id, body })
      .onConflictDoNothing()
      .returning();
    if (!inserted.length)
      throw new AdmissionError(
        "Your final feedback has already been recorded.",
      );
    await audit(tx, actor, "completion.intern_reflection", "enrollment", id);
  });
}

export async function decideClosure(
  db: GradmyDb,
  actor: string,
  id: string,
  input: {
    kind: typeof completionDecisions.$inferSelect.kind;
    reason: string;
    endsOn?: string;
  },
  now = new Date(),
) {
  return adminChange(db, actor, async (tx) => {
    const record = await enrollmentRecord(tx, id),
      { enrollment, batch, profile } = record;
    if (!ongoing(enrollment.state)) {
      const [existing] = await tx
        .select()
        .from(completionDecisions)
        .where(
          and(
            eq(completionDecisions.enrollmentId, id),
            eq(completionDecisions.kind, input.kind),
          ),
        )
        .limit(1);
      if (existing && input.kind === enrollment.state) return existing;
      throw new AdmissionError("This enrollment is already closed.");
    }
    const recommendation = await latestRecommendation(tx, id);
    const kind = input.kind;
    const today = localClock(now, batch.timeZone).day;
    let scorecardId: string | undefined;
    if (kind === "completed") {
      if (
        !recommendation ||
        !["complete", "hire"].includes(recommendation.kind)
      )
        throw new AdmissionError(
          "The assigned mentor needs to recommend completion first.",
        );
      if (recommendation.authorId !== batch.mentorId)
        throw new AdmissionError(
          "Ask the current assigned mentor for a recommendation.",
        );
      const data = await performanceEvidence(tx, record, now);
      if (data.blockers.length)
        throw new AdmissionError(data.blockers.join(" "));
      scorecardId = (await insertScorecard(tx, actor, id, data)).id;
    }
    if (
      kind === "extended" &&
      (!input.endsOn ||
        input.endsOn <= enrollment.endsOn ||
        input.endsOn < today ||
        input.endsOn > batch.endsOn)
    )
      throw new AdmissionError(
        "Choose a later end date within the batch schedule. Extend the batch dates first when needed.",
      );
    const endsOn = kind === "extended" ? input.endsOn! : enrollment.endsOn;
    const [saved] = await tx
      .insert(completionDecisions)
      .values({
        kind,
        reason: input.reason,
        authorId: actor,
        enrollmentId: id,
        recommendationId: recommendation?.id,
        scorecardId,
        recordedEndsOn: endsOn,
      })
      .returning();
    await tx
      .update(enrollments)
      .set({ state: kind, endsOn })
      .where(eq(enrollments.id, id));
    await tx.insert(enrollmentEvents).values({
      enrollmentId: id,
      actorId: actor,
      detail: {
        fromBatch: batch.id,
        toBatch: batch.id,
        previousState: enrollment.state,
        newState: kind,
        previousEnd: enrollment.endsOn,
        newEnd: endsOn,
        reason: input.reason,
      },
    });
    if (kind === "completed" && recommendation?.kind === "hire")
      await tx.insert(hiringHistory).values({
        enrollmentId: id,
        authorId: actor,
        kind: "recommended",
        note: "Mentor recommendation approved.",
      });
    await tx.insert(notification).values({
      userId: profile.userId,
      title: "Internship " + kind,
      body:
        kind === "extended"
          ? input.reason + " · New end date " + endsOn
          : input.reason,
    });
    await audit(
      tx,
      actor,
      "completion." + kind,
      "completion_decision",
      saved.id,
    );
    return saved;
  });
}

export async function recordHiring(
  db: GradmyDb,
  actor: string,
  id: string,
  kind: typeof hiringHistory.$inferSelect.kind,
  note: string,
) {
  return adminChange(db, actor, async (tx) => {
    const { enrollment } = await enrollmentRecord(tx, id);
    if (enrollment.state !== "completed")
      throw new AdmissionError(
        "Hiring outcomes are recorded for completed enrollments.",
      );
    const [item] = await tx
      .insert(hiringHistory)
      .values({ enrollmentId: id, kind, note, authorId: actor })
      .returning();
    await audit(
      tx,
      actor,
      "completion.hiring_" + kind,
      "hiring_outcome",
      item.id,
    );
    return item.id;
  });
}
export async function archiveBatch(db: GradmyDb, actor: string, id: string) {
  return adminChange(db, actor, async (tx) => {
    const [batch] = await tx.select().from(batches).where(eq(batches.id, id));
    if (!batch) throw new AdmissionError("Batch unavailable.");
    if (batch.status === "archived") return;
    const [open] = await tx
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.batchId, id),
          inArray(enrollments.state, unresolvedStates),
        ),
      )
      .orderBy(asc(enrollments.id))
      .limit(1);
    if (open)
      throw new AdmissionError(
        "Resolve every open enrollment before archiving this batch.",
      );
    if (
      batch.endsOn > localClock(new Date(), batch.timeZone).day &&
      batch.status !== "completed"
    )
      throw new AdmissionError("Archive the batch after its scheduled end.");
    await tx
      .update(batches)
      .set({ status: "archived" })
      .where(eq(batches.id, id));
    await audit(tx, actor, "batch.archived", "batch", id);
  });
}
