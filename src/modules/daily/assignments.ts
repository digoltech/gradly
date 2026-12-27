import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { formatDate } from "@/lib/dates";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  allocations,
  assignmentAttempts,
  assignmentReviews,
  assignments,
  assignmentUploads,
  enrollments,
  internProfiles,
  lessons,
  notification,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  applicantChange,
  audit,
  auditedWrite,
} from "@/modules/admissions/service";
import { localClock } from "./attendance";
import { ownedEnrollment, participating, staffChange } from "./scope";

type Assignment = typeof assignments.$inferSelect;
type AssignmentInput = Omit<
  typeof assignments.$inferInsert,
  "authorId" | "status" | "id"
>;
const validLink = (text: string) => {
  try {
    const url = new URL(text);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
    );
  } catch {
    return false;
  }
};
const editable = ["assigned", "draft", "revision"];

export async function configureAssignment(
  db: GradmyDb,
  actor: string,
  input: AssignmentInput,
  mode: "draft" | "published" | "archived",
  ids: string[],
  id?: string,
) {
  return staffChange(db, actor, input.batchId, async (tx, batch) => {
    if (input.opensAt >= input.dueAt)
      throw new AdmissionError("The deadline must follow the open time.");
    if (input.lessonId) {
      const [node] = await tx
        .select({ id: lessons.id })
        .from(lessons)
        .where(
          and(
            eq(lessons.id, input.lessonId),
            batch.curriculumId
              ? eq(lessons.curriculumId, batch.curriculumId)
              : sql`false`,
          ),
        );
      if (!node)
        throw new AdmissionError("Choose a lesson in this batch’s curriculum.");
    }
    const [before] = id
      ? await tx
          .select()
          .from(assignments)
          .where(and(eq(assignments.id, id), eq(assignments.batchId, batch.id)))
      : [];
    if (id && !before) throw new AdmissionError("Assignment unavailable.");
    if (before?.status === "archived")
      throw new AdmissionError("Archived assignments are read-only.");
    if (before?.status === "published") {
      if (mode === "draft")
        throw new AdmissionError("Published work cannot return to draft.");
      if (mode === "archived")
        await tx
          .update(assignments)
          .set({ status: "archived" })
          .where(eq(assignments.id, before.id));
      else {
        if (input.dueAt <= new Date())
          throw new AdmissionError("Choose a future deadline.");
        if (before.dueAt.getTime() === input.dueAt.getTime()) return before.id;
        await tx
          .update(assignments)
          .set({ dueAt: input.dueAt })
          .where(eq(assignments.id, before.id));
        const recipients = await tx
          .selectDistinct({ userId: internProfiles.userId })
          .from(allocations)
          .innerJoin(enrollments, eq(enrollments.id, allocations.enrollmentId))
          .innerJoin(
            internProfiles,
            eq(internProfiles.id, enrollments.profileId),
          )
          .where(
            and(
              eq(allocations.assignmentId, before.id),
              eq(enrollments.batchId, batch.id),
              inArray(allocations.status, ["assigned", "draft"]),
            ),
          );
        if (recipients.length)
          await tx.insert(notification).values(
            recipients.map(({ userId }) => ({
              userId,
              title: "Assignment deadline updated",
              body:
                before.title +
                " · Due " +
                formatDate(input.dueAt, batch.timeZone),
            })),
          );
      }
      await audit(
        tx,
        actor,
        mode === "archived"
          ? "assignment.archived"
          : "assignment.deadline_changed",
        "assignment",
        before.id,
      );
      return before.id;
    }
    if (mode === "archived")
      throw new AdmissionError("Only a published assignment can be archived.");
    if (mode === "draft") {
      const write = id
        ? tx
            .update(assignments)
            .set({ ...input, status: mode })
            .where(eq(assignments.id, id))
            .returning({ id: assignments.id })
        : tx
            .insert(assignments)
            .values({ ...input, authorId: actor, status: mode })
            .returning({ id: assignments.id });
      const savedId = await auditedWrite(
        tx,
        actor,
        "assignment.draft",
        "assignment",
        write,
      );
      if (!savedId) throw new AdmissionError("Assignment unavailable.");
      return savedId;
    }
    const [saved] = id
      ? await tx
          .update(assignments)
          .set({ ...input, status: mode })
          .where(eq(assignments.id, id))
          .returning()
      : await tx
          .insert(assignments)
          .values({ ...input, authorId: actor, status: mode })
          .returning();
    if (mode === "published") {
      const roster = await tx
        .select({ enrollmentId: enrollments.id, userId: internProfiles.userId })
        .from(enrollments)
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(
          and(
            eq(enrollments.batchId, batch.id),
            inArray(enrollments.state, participating),
            ids.length ? inArray(enrollments.id, [...new Set(ids)]) : undefined,
          ),
        );
      if (!roster.length || (ids.length && roster.length !== new Set(ids).size))
        throw new AdmissionError(
          "Choose eligible enrollments from this batch.",
        );
      await tx.insert(allocations).values(
        roster.map((x) => ({
          assignmentId: saved.id,
          enrollmentId: x.enrollmentId,
        })),
      );
      await tx.insert(notification).values(
        roster.map((x) => ({
          userId: x.userId,
          title: "New assignment",
          body:
            saved.title + " · Due " + formatDate(saved.dueAt, batch.timeZone),
        })),
      );
    }
    await audit(tx, actor, `assignment.${mode}`, "assignment", saved.id);
    return saved.id;
  });
}
export async function ownAllocation(
  tx: GradmyTransaction,
  actor: string,
  id: string,
  now: Date,
) {
  const [row] = await tx
    .select({ allocation: allocations, assignment: assignments })
    .from(allocations)
    .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
    .where(eq(allocations.id, id));
  if (!row) throw new AdmissionError("Assignment unavailable.");
  const { batch, enrollment } = await ownedEnrollment(
    tx,
    actor,
    row.allocation.enrollmentId,
  );
  const today = localClock(now, batch.timeZone).day;
  if (
    row.assignment.batchId !== batch.id ||
    !participating.some((x) => x === enrollment.state) ||
    today < enrollment.startsOn ||
    today > enrollment.endsOn ||
    row.assignment.status !== "published" ||
    row.assignment.opensAt > now
  )
    throw new AdmissionError("This assignment is not open for submissions.");
  return row;
}
function verifyWindow(assignment: Assignment, due: Date, now: Date) {
  const late = now > due;
  if (late && !assignment.allowLate)
    throw new AdmissionError("The submission deadline has passed.");
  return late;
}
export async function saveAttempt(
  db: GradmyDb,
  actor: string,
  id: string,
  body: string,
  submit: boolean,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const { allocation, assignment } = await ownAllocation(tx, actor, id, now);
    if (submit && allocation.status === "submitted") return;
    if (!editable.includes(allocation.status))
      throw new AdmissionError(
        "A reviewer must open a revision before changes can be made.",
      );
    const late = verifyWindow(
      assignment,
      allocation.revisionDueAt ?? assignment.dueAt,
      now,
    );
    if (!submit) {
      await tx
        .update(allocations)
        .set({
          draft: body,
          status: allocation.status === "revision" ? "revision" : "draft",
        })
        .where(eq(allocations.id, id));
      return;
    }
    const [previous] = await tx
      .select({ number: assignmentAttempts.number })
      .from(assignmentAttempts)
      .where(eq(assignmentAttempts.allocationId, id))
      .orderBy(desc(assignmentAttempts.number))
      .limit(1);
    if ((previous?.number ?? 0) >= assignment.attemptLimit)
      throw new AdmissionError("The attempt limit has been reached.");
    let uploadId: string | null = null;
    if (assignment.deliverable === "file") {
      const [upload] = await tx
        .select({ id: assignmentUploads.id })
        .from(assignmentUploads)
        .leftJoin(
          assignmentAttempts,
          eq(assignmentAttempts.uploadId, assignmentUploads.id),
        )
        .where(
          and(
            eq(assignmentUploads.allocationId, id),
            eq(assignmentUploads.status, "clean"),
            sql`${assignmentAttempts.id} is null`,
          ),
        )
        .orderBy(desc(assignmentUploads.createdAt))
        .limit(1);
      if (!upload)
        throw new AdmissionError(
          "Upload a new deliverable and wait for a clean scan.",
        );
      uploadId = upload.id;
    }
    if (
      (assignment.deliverable === "link" && !validLink(body)) ||
      (assignment.deliverable === "text" && !body)
    )
      throw new AdmissionError(
        "Enter the required deliverable before submitting.",
      );
    await tx.insert(assignmentAttempts).values({
      allocationId: id,
      number: (previous?.number ?? 0) + 1,
      body,
      uploadId,
      late,
    });
    await tx
      .update(allocations)
      .set({ status: "submitted", draft: body })
      .where(eq(allocations.id, id));
    await audit(tx, actor, "assignment.submitted", "allocation", id);
  });
}
export async function saveReview(
  db: GradmyDb,
  actor: string,
  batchId: string,
  attemptId: string,
  review: {
    marks: number | null;
    feedback: string;
    privateNote: string;
    revision: boolean;
    newDeadline: Date | null;
    publish: boolean;
  },
) {
  return staffChange(db, actor, batchId, async (tx, batch) => {
    const [row] = await tx
      .select({
        attempt: assignmentAttempts,
        allocation: allocations,
        assignment: assignments,
        userId: internProfiles.userId,
      })
      .from(assignmentAttempts)
      .innerJoin(
        allocations,
        eq(allocations.id, assignmentAttempts.allocationId),
      )
      .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
      .innerJoin(
        enrollments,
        and(
          eq(enrollments.id, allocations.enrollmentId),
          eq(enrollments.batchId, assignments.batchId),
        ),
      )
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .where(
        and(
          eq(assignmentAttempts.id, attemptId),
          eq(assignments.batchId, batchId),
        ),
      );
    if (!row || !["submitted", "under_review"].includes(row.allocation.status))
      throw new AdmissionError("This submission is unavailable for review.");
    const [latest] = await tx
      .select({ id: assignmentAttempts.id })
      .from(assignmentAttempts)
      .where(eq(assignmentAttempts.allocationId, row.allocation.id))
      .orderBy(desc(assignmentAttempts.number))
      .limit(1);
    if (latest.id !== attemptId)
      throw new AdmissionError("Review the latest submission attempt.");
    if (
      review.marks !== null &&
      (review.marks < 0 || review.marks > row.assignment.maxMarks)
    )
      throw new AdmissionError("Marks are outside the assignment range.");
    if (
      review.publish &&
      review.revision &&
      (row.attempt.number >= row.assignment.attemptLimit ||
        (!review.newDeadline &&
          !row.assignment.allowLate &&
          row.assignment.dueAt < new Date()))
    )
      throw new AdmissionError(
        "A revision needs another available attempt and an open deadline.",
      );
    if (review.newDeadline && review.newDeadline <= new Date())
      throw new AdmissionError("Choose a future revision deadline.");
    const values = {
      reviewerId: actor,
      marks: review.marks,
      feedback: review.feedback,
      privateNote: review.privateNote,
      revision: review.revision,
      publishedAt: review.publish ? new Date() : null,
      updatedAt: new Date(),
    };
    await tx
      .insert(assignmentReviews)
      .values({ attemptId, ...values })
      .onConflictDoUpdate({
        target: assignmentReviews.attemptId,
        set: values,
        setWhere: sql`${assignmentReviews.publishedAt} is null`,
      });
    await tx
      .update(allocations)
      .set({
        status: review.publish
          ? review.revision
            ? "revision"
            : "accepted"
          : "under_review",
        revisionDueAt:
          review.publish && review.revision ? review.newDeadline : null,
      })
      .where(eq(allocations.id, row.allocation.id));
    if (review.publish) {
      await tx.insert(notification).values({
        userId: row.userId,
        title: review.revision
          ? "Assignment revision requested"
          : "Assignment feedback published",
        body:
          row.assignment.title +
          (review.revision
            ? " · Due " +
              formatDate(
                review.newDeadline ?? row.assignment.dueAt,
                batch.timeZone,
              )
            : ""),
      });
      await audit(
        tx,
        actor,
        "assignment.review_published",
        "attempt",
        attemptId,
      );
    }
  });
}
