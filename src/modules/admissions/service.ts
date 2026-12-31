import { randomBytes } from "node:crypto";
import {
  and,
  asc,
  desc,
  eq,
  exists,
  inArray,
  sql,
  type SQLWrapper,
} from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import { commitGuardedStatement } from "@/db/commit-statement";
import {
  admissionDocuments,
  applicationDecisions,
  applicationRevisions,
  applications,
  auditEvent,
  batches,
  courses,
  curriculumVersions,
  enrollmentEvents,
  enrollments,
  inquiries,
  inquiryEvents,
  internProfiles,
  notification,
  registrationForms,
  roleGrant,
  user,
} from "@/db/schema";
import { assertActiveAdmin } from "@/modules/staff/service";
import {
  AdmissionError,
  applicationSteps,
  batchIneligibilityReason,
  isEditable,
  localDay,
  occupiedStates,
  unresolvedStates,
} from "./rules";
import type {
  batchFields,
  courseFields,
  enrollmentStates,
  inquiryFields,
} from "./rules";
import type { z } from "zod";

function requireResult<T>(value: T | undefined | null, message: string): T {
  if (!value) throw new AdmissionError(message);
  return value;
}

export async function serializeAdmissions(tx: GradmyTransaction) {
  await tx.execute(sql`select pg_advisory_xact_lock(50885125)`);
}
export async function lockAdmissionsChange(tx: GradmyTransaction) {
  // Materialization forces the existing staff -> admissions lock order.
  // Authorization runs in a subsequent statement with a fresh READ COMMITTED snapshot.
  await tx.execute(sql`with staff_lock as materialized (
    select pg_advisory_xact_lock(50885124)
  ) select pg_advisory_xact_lock(50885125) from staff_lock`);
}

const independentGuard = sql`with staff_lock as materialized (
  select pg_advisory_xact_lock_shared(50885124)
) select pg_advisory_xact_lock_shared(50885125) from staff_lock`;

export async function lockIndependentChange(tx: GradmyTransaction) {
  // Role changes and admissions workflows retain their exclusive locks.
  // Independent record writes share those guards and serialize on their own rows.
  await tx.execute(independentGuard);
}

function auditedStatement(
  actor: string,
  action: string,
  type: string,
  write: SQLWrapper,
) {
  return sql`with saved(id) as (${write.getSQL()})
    insert into ${auditEvent} (actor_id, action, target_type, target_id)
    select ${actor}, ${action}, ${type}, saved.id::text from saved
    returning target_id as id`;
}

export async function auditedIndependentWrite(
  db: GradmyDb,
  actor: string,
  action: string,
  type: string,
  write: SQLWrapper,
) {
  return commitGuardedStatement(
    db.$client,
    independentGuard,
    auditedStatement(actor, action, type, write),
  );
}

export async function auditedWrite(
  tx: GradmyTransaction,
  actor: string,
  action: string,
  type: string,
  write: SQLWrapper,
) {
  const result = await tx.execute<{ id: string }>(
    auditedStatement(actor, action, type, write),
  );
  return result.rows[0]?.id;
}

export async function adminChange<T>(
  db: GradmyDb,
  actor: string,
  operation: (tx: GradmyTransaction) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await lockAdmissionsChange(tx);
    await assertActiveAdmin(tx, actor);
    return operation(tx);
  });
}
export async function audit(
  tx: GradmyTransaction,
  actor: string,
  action: string,
  type: string,
  targetId: string,
) {
  await tx
    .insert(auditEvent)
    .values({ actorId: actor, action, targetType: type, targetId });
}
export async function applicantChange<T>(
  db: GradmyDb,
  actor: string,
  operation: (tx: GradmyTransaction) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await lockAdmissionsChange(tx);
    const [account] = await tx
      .select({ id: user.id })
      .from(user)
      .where(
        and(
          eq(user.id, actor),
          eq(user.status, "active"),
          eq(user.emailVerified, true),
        ),
      );
    requireResult(account, "A verified active account is required.");
    return operation(tx);
  });
}
export function courseAvailable(
  course: typeof courses.$inferSelect,
  today = localDay(),
) {
  return (
    course.status === "published" &&
    (!course.opensOn || course.opensOn <= today) &&
    (!course.closesOn || course.closesOn >= today)
  );
}
export async function saveCourse(
  db: GradmyDb,
  actor: string,
  input: z.infer<typeof courseFields>,
  courseId?: string,
) {
  const values = {
    ...input,
    opensOn: input.opensOn || null,
    closesOn: input.closesOn || null,
    thumbnail: input.thumbnail || null,
  };
  if (courseId) {
    // This statement starts after the guards have been acquired. Its fresh snapshot
    // checks current admin access in the same round trip as the write and audit.
    const admin = db
      .select({ id: user.id })
      .from(user)
      .innerJoin(
        roleGrant,
        and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "admin")),
      )
      .where(
        and(
          eq(user.id, actor),
          eq(user.status, "active"),
          eq(user.emailVerified, true),
        ),
      );
    const write = db
      .update(courses)
      .set(values)
      .where(and(eq(courses.id, courseId), exists(admin)))
      .returning({ id: courses.id });
    const id = await auditedIndependentWrite(
      db,
      actor,
      "course.saved",
      "course",
      write,
    );
    if (id) return id;
    // Only unsuccessful writes need a second query to distinguish missing access.
    await db.transaction((tx) => assertActiveAdmin(tx, actor));
    throw new AdmissionError("Course no longer exists.");
  }
  return db.transaction(async (tx) => {
    await lockIndependentChange(tx);
    await assertActiveAdmin(tx, actor);
    return requireResult(
      await auditedWrite(
        tx,
        actor,
        "course.saved",
        "course",
        tx.insert(courses).values(values).returning({ id: courses.id }),
      ),
      "Course no longer exists.",
    );
  });
}
export async function saveCurriculum(
  db: GradmyDb,
  actor: string,
  courseId: string,
  overview: string,
  publish: boolean,
) {
  return adminChange(db, actor, async (tx) => {
    const [course] = await tx
      .select({ id: courses.id })
      .from(courses)
      .where(eq(courses.id, courseId));
    requireResult(course, "Course no longer exists.");
    const [latest] = await tx
      .select()
      .from(curriculumVersions)
      .where(eq(curriculumVersions.courseId, courseId))
      .orderBy(desc(curriculumVersions.version))
      .limit(1);
    const data = { overview, publishedAt: publish ? new Date() : null };
    const [version] =
      latest && !latest.publishedAt
        ? await tx
            .update(curriculumVersions)
            .set(data)
            .where(eq(curriculumVersions.id, latest.id))
            .returning()
        : await tx
            .insert(curriculumVersions)
            .values({ ...data, courseId, version: (latest?.version ?? 0) + 1 })
            .returning();
    await audit(
      tx,
      actor,
      publish ? "curriculum.published" : "curriculum.drafted",
      "curriculum",
      version.id,
    );
  });
}
export async function saveBatch(
  db: GradmyDb,
  actor: string,
  input: z.infer<typeof batchFields>,
  batchId?: string,
) {
  return adminChange(db, actor, async (tx) => {
    if (input.curriculumId) {
      const [version] = await tx
        .select()
        .from(curriculumVersions)
        .where(
          and(
            eq(curriculumVersions.id, input.curriculumId),
            eq(curriculumVersions.courseId, input.courseId),
          ),
        );
      if (!version?.publishedAt)
        throw new AdmissionError(
          "Choose a published curriculum for this course.",
        );
    }
    const [mentor] = await tx
      .select({ id: user.id })
      .from(user)
      .innerJoin(
        roleGrant,
        and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "mentor")),
      )
      .where(and(eq(user.id, input.mentorId), eq(user.status, "active")));
    if (!mentor) throw new AdmissionError("Choose an active mentor.");
    if (input.status !== "draft" && !input.curriculumId)
      throw new AdmissionError(
        "Publish and assign a curriculum before opening the batch.",
      );
    if (batchId) {
      const [existing] = await tx
        .select()
        .from(batches)
        .where(eq(batches.id, batchId));
      requireResult(existing, "Batch no longer exists.");
      const enrolled = await tx
        .select({ state: enrollments.state })
        .from(enrollments)
        .where(eq(enrollments.batchId, batchId));
      if (
        enrolled.length &&
        (existing.courseId !== input.courseId ||
          existing.curriculumId !== input.curriculumId)
      )
        throw new AdmissionError(
          "This batch has enrollment history. Create another batch to change course or curriculum.",
        );
      if (
        enrolled.filter((x) => occupiedStates.some((s) => s === x.state))
          .length > input.capacity
      )
        throw new AdmissionError(
          "Capacity is below the current enrollment count.",
        );
      if (
        ["archived", "completed"].includes(input.status) &&
        enrolled.some((x) => unresolvedStates.some((s) => s === x.state))
      )
        throw new AdmissionError(
          "Resolve existing enrollments before closing the batch.",
        );
    }
    const values = { ...input, curriculumId: input.curriculumId || null };
    const [row] = batchId
      ? await tx
          .update(batches)
          .set(values)
          .where(eq(batches.id, batchId))
          .returning()
      : await tx.insert(batches).values(values).returning();
    await audit(tx, actor, "batch.saved", "batch", row.id);
    return row.id;
  });
}
export async function recordInquiry(
  db: GradmyDb,
  input: z.infer<typeof inquiryFields>,
) {
  const [row] = await db
    .insert(inquiries)
    .values({
      name: input.name,
      email: input.email,
      phone: input.phone,
      college: input.college,
      source: input.source,
      message: input.message,
      courseId: input.courseId || null,
      consentAt: new Date(),
    })
    .returning({ id: inquiries.id });
  return row.id;
}
async function currentForm(tx: GradmyTransaction) {
  await tx
    .insert(registrationForms)
    .values({ version: 1 })
    .onConflictDoNothing();
  const [form] = await tx
    .select()
    .from(registrationForms)
    .orderBy(desc(registrationForms.version))
    .limit(1);
  return form;
}
async function findOrStart(
  tx: GradmyTransaction,
  subject: string,
  courseId: string,
) {
  const [existing] = await tx
    .select()
    .from(applications)
    .where(
      and(
        eq(applications.userId, subject),
        eq(applications.courseId, courseId),
        inArray(applications.status, ["draft", "pending", "revision"]),
      ),
    )
    .orderBy(desc(applications.createdAt))
    .limit(1);
  if (existing) return existing.id;
  const form = await currentForm(tx);
  const [row] = await tx
    .insert(applications)
    .values({ userId: subject, courseId, formVersion: form.version })
    .returning();
  return row.id;
}
export async function startApplication(
  db: GradmyDb,
  actor: string,
  courseId: string,
) {
  return applicantChange(db, actor, async (tx) => {
    const [course] = await tx
      .select()
      .from(courses)
      .where(eq(courses.id, courseId));
    if (!course || !courseAvailable(course))
      throw new AdmissionError("Registration is closed for this course.");
    return findOrStart(tx, actor, courseId);
  });
}
export async function updateInquiry(
  db: GradmyDb,
  actor: string,
  inquiryId: string,
  input: {
    status: typeof inquiries.$inferSelect.status;
    followUp: string | null;
    ownerId: string | null;
    note: string;
    convert: boolean;
  },
) {
  return adminChange(db, actor, async (tx) => {
    const [record] = await tx
      .select()
      .from(inquiries)
      .where(eq(inquiries.id, inquiryId));
    requireResult(record, "Contact record no longer exists.");
    let applicationId = record.applicationId;
    if (input.convert && !applicationId) {
      const [person] = await tx
        .select()
        .from(user)
        .where(
          and(
            eq(user.email, record.email),
            eq(user.emailVerified, true),
            eq(user.status, "active"),
          ),
        );
      if (!person || !record.courseId)
        throw new AdmissionError(
          "Conversion requires a matching verified account and a selected course.",
        );
      applicationId = await findOrStart(tx, person.id, record.courseId);
    }
    if (input.ownerId) await assertActiveAdmin(tx, input.ownerId);
    if (input.status === "closed" && !input.note)
      throw new AdmissionError("Enter a closing reason.");
    await tx
      .update(inquiries)
      .set({
        ownerId: input.ownerId,
        followUp: input.followUp,
        status: input.convert ? "registered" : input.status,
        applicationId,
        convertedAt:
          applicationId && !record.applicationId
            ? new Date()
            : record.convertedAt,
      })
      .where(eq(inquiries.id, inquiryId));
    if (input.note)
      await tx
        .insert(inquiryEvents)
        .values({ inquiryId, authorId: actor, note: input.note });
    await audit(tx, actor, "inquiry.updated", "inquiry", inquiryId);
  });
}
export async function applicationOwned(
  tx: GradmyTransaction,
  actor: string,
  id: string,
) {
  const [app] = await tx
    .select()
    .from(applications)
    .where(and(eq(applications.id, id), eq(applications.userId, actor)));
  return requireResult(app, "Application is unavailable.");
}
export async function saveStep(
  db: GradmyDb,
  actor: string,
  id: string,
  step: number,
  data: Record<string, string>,
) {
  return applicantChange(db, actor, async (tx) => {
    const app = await applicationOwned(tx, actor, id);
    if (!isEditable(app.status) || step > app.step)
      throw new AdmissionError("This application step is unavailable.");
    const rule = applicationSteps[step - 1];
    if (!rule) throw new AdmissionError("Invalid application step.");
    const values = rule.parse(data);
    const batchId = "batchId" in values ? values.batchId || null : app.batchId;
    if (batchId) {
      const [batch] = await tx
        .select()
        .from(batches)
        .where(eq(batches.id, batchId));
      if (!batch || batch.courseId !== app.courseId)
        throw new AdmissionError("Choose a batch for this course.");
    }
    await tx
      .update(applications)
      .set({
        draft: { ...app.draft, ...values },
        batchId,
        step: Math.max(app.step, step + 1),
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id));
  });
}
export async function submitApplication(
  db: GradmyDb,
  actor: string,
  id: string,
  extras: Record<string, string>,
  consent: boolean,
) {
  return applicantChange(db, actor, async (tx) => {
    const app = await applicationOwned(tx, actor, id);
    if (app.status === "pending") return;
    if (!isEditable(app.status) || app.step !== 5 || !consent)
      throw new AdmissionError(
        "Complete the earlier steps and confirm the declaration.",
      );
    for (const rule of applicationSteps) rule.parse(app.draft);
    const [course] = await tx
      .select()
      .from(courses)
      .where(eq(courses.id, app.courseId));
    if (!course || !courseAvailable(course))
      throw new AdmissionError("Registration is closed for this course.");
    const [form] = await tx
      .select()
      .from(registrationForms)
      .where(eq(registrationForms.version, app.formVersion));
    const additional = Object.fromEntries(
      form.extraFields.map((field, index) => {
        const value = (extras[`extra${index}`] ?? "").trim().slice(0, 500);
        if (field.required && !value)
          throw new AdmissionError(`Complete ${field.label}.`);
        return ["Custom: " + field.label, value];
      }),
    );
    const [document] = await tx
      .select()
      .from(admissionDocuments)
      .where(
        and(
          eq(admissionDocuments.applicationId, id),
          eq(admissionDocuments.status, "clean"),
        ),
      )
      .orderBy(desc(admissionDocuments.createdAt))
      .limit(1);
    const [previous] = await tx
      .select({ number: applicationRevisions.number })
      .from(applicationRevisions)
      .where(eq(applicationRevisions.applicationId, id))
      .orderBy(desc(applicationRevisions.number))
      .limit(1);
    await tx.insert(applicationRevisions).values({
      applicationId: id,
      number: (previous?.number ?? 0) + 1,
      batchId: app.batchId,
      documentId: document?.id ?? null,
      snapshot: { ...app.draft, ...additional },
      consentAt: new Date(),
    });
    await tx
      .update(applications)
      .set({ status: "pending", updatedAt: new Date() })
      .where(eq(applications.id, id));
    await tx.insert(notification).values({
      userId: actor,
      title: "Application submitted",
      body: "Your application is ready for review.",
    });
    await audit(tx, actor, "application.submitted", "application", id);
  });
}
export async function listBatchOptions(
  db: GradmyDb,
  options: { courseId?: string; currentBatchId?: string } = {},
) {
  const rows = await db
    .select({
      id: batches.id,
      label: batches.label,
      status: batches.status,
      endsOn: batches.endsOn,
      timeZone: batches.timeZone,
      curriculumId: batches.curriculumId,
      curriculumPublished: sql<boolean>`${curriculumVersions.publishedAt} is not null`,
      mentorId: batches.mentorId,
      mentorStatus: user.status,
      mentorHasRole: sql<boolean>`exists (
        select 1 from ${roleGrant}
        where ${roleGrant.userId} = ${batches.mentorId}
          and ${roleGrant.role} = 'mentor'
      )`,
      occupied: sql<number>`(
        select count(*)::int from ${enrollments}
        where ${enrollments.batchId} = ${batches.id}
          and ${inArray(enrollments.state, occupiedStates)}
      )`,
      capacity: batches.capacity,
    })
    .from(batches)
    .leftJoin(
      curriculumVersions,
      eq(curriculumVersions.id, batches.curriculumId),
    )
    .leftJoin(user, eq(user.id, batches.mentorId))
    .where(
      options.courseId ? eq(batches.courseId, options.courseId) : undefined,
    )
    .orderBy(asc(batches.label))
    .limit(250);
  return rows.map((row) => {
    const reason = batchIneligibilityReason(row);
    const keepCurrent = row.id === options.currentBatchId;
    return {
      value: row.id,
      label: reason ? `${row.label} (${reason})` : row.label,
      disabled: Boolean(reason) && !keepCurrent,
    };
  });
}
async function eligibleBatch(
  tx: GradmyTransaction,
  batchId: string,
  courseId: string,
) {
  const [batch] = await tx
    .select()
    .from(batches)
    .where(eq(batches.id, batchId));
  if (
    !batch ||
    batch.courseId !== courseId ||
    !batch.curriculumId ||
    !batch.mentorId ||
    !["upcoming", "active"].includes(batch.status) ||
    batch.endsOn < localDay(batch.timeZone)
  )
    throw new AdmissionError(
      "Choose an eligible open batch with a mentor and published curriculum.",
    );
  const [mentor] = await tx
    .select({ id: user.id })
    .from(user)
    .innerJoin(
      roleGrant,
      and(eq(roleGrant.userId, user.id), eq(roleGrant.role, "mentor")),
    )
    .where(and(eq(user.id, batch.mentorId), eq(user.status, "active")));
  if (!mentor) throw new AdmissionError("Assign an active mentor first.");
  const occupied = await tx
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(
        eq(enrollments.batchId, batch.id),
        inArray(enrollments.state, occupiedStates),
      ),
    );
  if (occupied.length >= batch.capacity)
    throw new AdmissionError("The selected batch is full.");
  return { ...batch, curriculumId: batch.curriculumId };
}
export async function decideApplication(
  db: GradmyDb,
  actor: string,
  id: string,
  input: {
    status: "approved" | "rejected" | "revision";
    batchId: string;
    note: string;
    internal: string;
  },
) {
  return adminChange(db, actor, async (tx) => {
    const [app] = await tx
      .select()
      .from(applications)
      .where(eq(applications.id, id));
    requireResult(app, "Application is unavailable.");
    if (app.status === "approved" && input.status === "approved") return;
    if (app.status !== "pending")
      throw new AdmissionError(
        "Only an application awaiting review can be decided.",
      );
    if (input.status === "approved") {
      const [person] = await tx
        .select()
        .from(user)
        .where(
          and(
            eq(user.id, app.userId),
            eq(user.emailVerified, true),
            eq(user.status, "active"),
          ),
        );
      requireResult(
        person,
        "The applicant must have an active verified account.",
      );
      const [revision] = await tx
        .select({
          revision: applicationRevisions,
          documentStatus: admissionDocuments.status,
        })
        .from(applicationRevisions)
        .leftJoin(
          admissionDocuments,
          eq(admissionDocuments.id, applicationRevisions.documentId),
        )
        .where(eq(applicationRevisions.applicationId, id))
        .orderBy(desc(applicationRevisions.number))
        .limit(1);
      if (
        !revision ||
        (revision.revision.documentId !== null &&
          revision.documentStatus !== "clean")
      )
        throw new AdmissionError(
          "A complete submitted application is required. Any attached resume must pass scanning.",
        );
      const batch = await eligibleBatch(tx, input.batchId, app.courseId);
      let [profile] = await tx
        .select()
        .from(internProfiles)
        .where(eq(internProfiles.userId, app.userId));
      const data = revision.revision.snapshot;
      if (!profile)
        [profile] = await tx
          .insert(internProfiles)
          .values({
            userId: app.userId,
            internCode: `GR-${randomBytes(6).toString("hex").toUpperCase()}`,
            name: data.name,
            phone: data.phone,
            college: data.college,
            degree: data.degree,
            graduationYear: data.graduationYear,
            skills: data.skills,
            portfolio: data.portfolio,
          })
          .returning();
      await tx.insert(enrollments).values({
        profileId: profile.id,
        applicationId: id,
        batchId: batch.id,
        curriculumId: batch.curriculumId,
        startsOn: batch.startsOn,
        endsOn: batch.endsOn,
        state:
          batch.startsOn > localDay(batch.timeZone) ? "upcoming" : "active",
      });
      await tx
        .update(inquiries)
        .set({ status: "enrolled" })
        .where(eq(inquiries.applicationId, id));
    }
    await tx
      .update(applications)
      .set({
        status: input.status,
        applicantFeedback: input.note,
        updatedAt: new Date(),
      })
      .where(eq(applications.id, id));
    await tx.insert(applicationDecisions).values({
      applicationId: id,
      reviewerId: actor,
      status: input.status,
      applicantNotes: input.note,
      internalNotes: input.internal,
    });
    await tx.insert(notification).values({
      userId: app.userId,
      title:
        input.status === "revision"
          ? "Application changes requested"
          : `Application ${input.status}`,
      body: input.note || "Check your application status for details.",
    });
    await audit(tx, actor, `application.${input.status}`, "application", id);
  });
}
export async function changeEnrollment(
  db: GradmyDb,
  actor: string,
  id: string,
  input: {
    batchId: string;
    endsOn: string;
    state: (typeof enrollmentStates)[number];
    reason: string;
  },
) {
  return adminChange(db, actor, async (tx) => {
    const [row] = await tx
      .select()
      .from(enrollments)
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .where(eq(enrollments.id, id));
    if (!row) throw new AdmissionError("Enrollment is unavailable.");
    const old = row.enrollments;
    if (["completed", "discontinued", "terminated"].includes(input.state))
      throw new AdmissionError(
        "Use Completion to record a final enrollment decision.",
      );
    if (!unresolvedStates.some((state) => state === old.state))
      throw new AdmissionError("Closed enrollments are read-only.");
    const moving = input.batchId !== old.batchId;
    const batch = moving
      ? await eligibleBatch(tx, input.batchId, row.batches.courseId)
      : row.batches;
    const startsOn = moving ? batch.startsOn : old.startsOn;
    if (input.endsOn < startsOn)
      throw new AdmissionError("End date must follow the start.");
    await tx
      .update(enrollments)
      .set({
        batchId: batch.id,
        curriculumId: batch.curriculumId ?? old.curriculumId,
        startsOn,
        endsOn: input.endsOn,
        state: input.state,
        acknowledgedAt: moving ? null : old.acknowledgedAt,
      })
      .where(eq(enrollments.id, id));
    await tx.insert(enrollmentEvents).values({
      enrollmentId: id,
      actorId: actor,
      detail: {
        fromBatch: old.batchId,
        toBatch: batch.id,
        previousStart: old.startsOn,
        newStart: startsOn,
        previousEnd: old.endsOn,
        newEnd: input.endsOn,
        previousCurriculum: old.curriculumId,
        previousState: old.state,
        newState: input.state,
        reason: input.reason,
      },
    });
    await audit(tx, actor, "enrollment.changed", "enrollment", id);
  });
}
