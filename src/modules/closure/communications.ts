import { and, asc, eq, inArray, isNull, lte, or, sql } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  allocations,
  announcementRecipients,
  announcements,
  assessmentAllocations,
  assessments,
  assignments,
  attendancePolicies,
  batches,
  courses,
  enrollments,
  internProfiles,
  lessonCompletions,
  lessons,
  notification,
  notificationEvents,
  notificationPreferences,
  projectMembers,
  projects,
  roleGrant,
  user,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  audit,
  serializeAdmissions,
} from "@/modules/admissions/service";
import {
  canManageBatch,
  participating,
  staffChange,
} from "@/modules/daily/scope";
import { lockStaffChanges } from "@/modules/staff/service";

type Scope = typeof announcements.$inferSelect.scope;
type AnnouncementInput = {
  scope: Scope;
  target?: string;
  title: string;
  body: string;
  scheduledAt: Date;
  draft?: boolean;
};

async function publish(
  tx: GradmyTransaction,
  item: typeof announcements.$inferSelect,
  now: Date,
) {
  const participants = await tx
    .selectDistinct({ id: internProfiles.userId })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .innerJoin(user, eq(user.id, internProfiles.userId))
    .leftJoin(
      notificationPreferences,
      eq(notificationPreferences.userId, user.id),
    )
    .where(
      and(
        inArray(enrollments.state, participating),
        eq(user.status, "active"),
        eq(user.emailVerified, true),
        or(
          eq(notificationPreferences.announcements, true),
          isNull(notificationPreferences.userId),
        ),
        item.batchId ? eq(batches.id, item.batchId) : undefined,
        item.courseId ? eq(batches.courseId, item.courseId) : undefined,
      ),
    );
  const staff =
    item.scope === "company"
      ? await tx
          .selectDistinct({ id: user.id })
          .from(user)
          .innerJoin(roleGrant, eq(roleGrant.userId, user.id))
          .leftJoin(
            notificationPreferences,
            eq(notificationPreferences.userId, user.id),
          )
          .where(
            and(
              eq(user.status, "active"),
              eq(user.emailVerified, true),
              or(
                eq(notificationPreferences.announcements, true),
                isNull(notificationPreferences.userId),
              ),
            ),
          )
      : [];
  const recipients = [...new Set([...participants, ...staff].map((x) => x.id))];
  const changed = await tx
    .update(announcements)
    .set({ publishedAt: now })
    .where(
      and(
        eq(announcements.id, item.id),
        isNull(announcements.publishedAt),
        isNull(announcements.archivedAt),
      ),
    )
    .returning();
  if (!changed.length) return;
  for (let start = 0; start < recipients.length; start += 500) {
    const users = recipients.slice(start, start + 500);
    await tx
      .insert(announcementRecipients)
      .values(users.map((userId) => ({ announcementId: item.id, userId })));
    await tx.insert(notification).values(
      users.map((userId) => ({
        userId,
        title: item.title,
        body: item.body,
        href: "/notifications/announcements/" + item.id,
      })),
    );
  }
  await audit(
    tx,
    item.authorId,
    "announcement.published",
    "announcement",
    item.id,
  );
}
export async function saveAnnouncement(
  db: GradmyDb,
  actor: string,
  input: AnnouncementInput,
  mentor: boolean,
  now = new Date(),
) {
  const save = async (tx: GradmyTransaction) => {
    if (input.scope === "course") {
      const [course] = await tx
        .select()
        .from(courses)
        .where(eq(courses.id, input.target!));
      if (!course) throw new AdmissionError("Select an available course.");
    }
    if (input.scope === "batch") {
      const [batch] = await tx
        .select()
        .from(batches)
        .where(eq(batches.id, input.target!));
      if (!batch) throw new AdmissionError("Select an available batch.");
    }
    const [item] = await tx
      .insert(announcements)
      .values({
        scope: input.scope,
        authorId: actor,
        title: input.title,
        body: input.body,
        scheduledAt: input.scheduledAt,
        draft: input.draft ?? false,
        courseId: input.scope === "course" ? input.target : null,
        batchId: input.scope === "batch" ? input.target : null,
      })
      .returning();
    if (!item.draft && item.scheduledAt <= now) await publish(tx, item, now);
    else
      await audit(
        tx,
        actor,
        item.draft ? "announcement.drafted" : "announcement.scheduled",
        "announcement",
        item.id,
      );
    return item;
  };
  if (input.scope !== "company" && !input.target)
    throw new AdmissionError("Choose an announcement audience.");
  if (mentor) {
    if (input.scope !== "batch")
      throw new AdmissionError("Mentors can announce to assigned batches.");
    return staffChange(db, actor, input.target!, save);
  }
  return adminChange(db, actor, save);
}
export async function archiveAnnouncement(
  db: GradmyDb,
  actor: string,
  id: string,
  mentor: boolean,
  batchId?: string,
) {
  const save = async (tx: GradmyTransaction) => {
    const [row] = await tx
      .update(announcements)
      .set({ archivedAt: new Date() })
      .where(
        and(
          eq(announcements.id, id),
          isNull(announcements.archivedAt),
          mentor
            ? and(
                eq(announcements.batchId, batchId!),
                eq(announcements.authorId, actor),
              )
            : undefined,
        ),
      )
      .returning();
    if (!row) throw new AdmissionError("Announcement unavailable.");
    await audit(tx, actor, "announcement.archived", "announcement", id);
  };
  if (mentor) {
    if (!batchId) throw new AdmissionError("Choose an assigned batch.");
    return staffChange(db, actor, batchId, save);
  }
  return adminChange(db, actor, save);
}

export async function saveNotificationPreferences(
  db: GradmyDb,
  actor: string,
  preferences: { announcements: boolean; reminders: boolean },
) {
  return applicantChange(db, actor, (tx) =>
    tx
      .insert(notificationPreferences)
      .values({ userId: actor, ...preferences })
      .onConflictDoUpdate({
        target: notificationPreferences.userId,
        set: preferences,
      }),
  );
}

async function reminderRows(tx: GradmyTransaction, now: Date) {
  const cutoff = new Date(now.getTime() + 86400000),
    stamp = now.toISOString(),
    next = cutoff.toISOString();
  const current = sql`(${stamp}::timestamptz at time zone ${batches.timeZone})::date`;
  const due = sql`coalesce(${allocations.revisionDueAt},${assignments.dueAt})`;
  const projectDue = sql`coalesce(${projects.revisionDueOn},${projects.dueOn})`;
  const accountFilter = and(
    eq(user.status, "active"),
    eq(user.emailVerified, true),
    inArray(enrollments.state, participating),
    sql`${current} between ${enrollments.startsOn} and ${enrollments.endsOn}`,
    or(
      isNull(notificationPreferences.userId),
      eq(notificationPreferences.reminders, true),
    ),
  );
  const [taskRows, projectRows, examRows] = await Promise.all([
    tx
      .select({
        id: allocations.id,
        title: assignments.title,
        person: user.id,
        deadline: sql<string>`${due}::text`,
      })
      .from(allocations)
      .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
      .innerJoin(
        enrollments,
        and(
          eq(enrollments.id, allocations.enrollmentId),
          eq(enrollments.batchId, assignments.batchId),
        ),
      )
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .innerJoin(user, eq(user.id, internProfiles.userId))
      .leftJoin(
        notificationPreferences,
        eq(notificationPreferences.userId, user.id),
      )
      .where(
        and(
          accountFilter,
          eq(assignments.status, "published"),
          inArray(allocations.status, ["assigned", "draft", "revision"]),
          lte(assignments.opensAt, now),
          sql`${due} > ${stamp}::timestamptz and ${due} <= ${next}::timestamptz`,
        ),
      ),
    tx
      .select({
        id: projects.id,
        title: projects.title,
        person: user.id,
        deadline: sql<string>`${projectDue}::text`,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projects.id, projectMembers.projectId))
      .innerJoin(
        enrollments,
        and(
          eq(enrollments.id, projectMembers.enrollmentId),
          eq(enrollments.batchId, projects.batchId),
        ),
      )
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .innerJoin(user, eq(user.id, internProfiles.userId))
      .leftJoin(
        notificationPreferences,
        eq(notificationPreferences.userId, user.id),
      )
      .where(
        and(
          accountFilter,
          inArray(projects.state, [
            "assigned",
            "in_progress",
            "revision_requested",
          ]),
          sql`${projectDue} between ${current} and ${current}+1`,
        ),
      ),
    tx
      .select({
        id: assessmentAllocations.id,
        title: assessments.title,
        person: user.id,
        deadline: sql<string>`${assessments.closesAt}::text`,
      })
      .from(assessmentAllocations)
      .innerJoin(
        assessments,
        eq(assessments.id, assessmentAllocations.assessmentId),
      )
      .innerJoin(
        enrollments,
        and(
          eq(enrollments.id, assessmentAllocations.enrollmentId),
          eq(enrollments.batchId, assessments.batchId),
        ),
      )
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .innerJoin(user, eq(user.id, internProfiles.userId))
      .leftJoin(
        notificationPreferences,
        eq(notificationPreferences.userId, user.id),
      )
      .where(
        and(
          accountFilter,
          eq(assessments.state, "published"),
          lte(assessments.opensAt, now),
          sql`${assessments.closesAt} > ${stamp}::timestamptz and ${assessments.closesAt} <= ${next}::timestamptz`,
          sql`not exists (select 1 from assessment_attempts a where a.allocation_id=${assessmentAllocations.id} and a.state='submitted')`,
        ),
      ),
  ]);
  return [
    ...taskRows.map((row) => ({ ...row, kind: "Assignment" })),
    ...projectRows.map((row) => ({ ...row, kind: "Project" })),
    ...examRows.map((row) => ({ ...row, kind: "Assessment" })),
  ];
}

async function sendLessonReleases(tx: GradmyTransaction, now: Date) {
  const stamp = now.toISOString();
  const localDate = sql`(${stamp}::timestamptz at time zone ${batches.timeZone})::date`;
  const due = sql`${enrollments.startsOn}+greatest(0,${lessons.releaseDay}+coalesce(${attendancePolicies.releaseOffset},0))`;
  const rows = await tx
    .select({
      lessonId: lessons.id,
      title: lessons.title,
      enrollmentId: enrollments.id,
      userId: user.id,
    })
    .from(enrollments)
    .innerJoin(batches, eq(batches.id, enrollments.batchId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .innerJoin(user, eq(user.id, internProfiles.userId))
    .innerJoin(lessons, eq(lessons.curriculumId, enrollments.curriculumId))
    .leftJoin(attendancePolicies, eq(attendancePolicies.batchId, batches.id))
    .leftJoin(
      lessonCompletions,
      and(
        eq(lessonCompletions.enrollmentId, enrollments.id),
        eq(lessonCompletions.lessonId, lessons.id),
      ),
    )
    .leftJoin(
      notificationPreferences,
      eq(notificationPreferences.userId, user.id),
    )
    .where(
      and(
        eq(user.status, "active"),
        eq(user.emailVerified, true),
        inArray(enrollments.state, participating),
        isNull(lessonCompletions.lessonId),
        or(
          isNull(notificationPreferences.userId),
          eq(notificationPreferences.reminders, true),
        ),
        sql`${localDate} between ${enrollments.startsOn} and ${enrollments.endsOn}`,
        sql`${due} between ${localDate}-1 and ${localDate}`,
      ),
    );
  let notices = 0;
  for (const row of rows) {
    const key = "lesson/" + row.enrollmentId + "/" + row.lessonId;
    const inserted = await tx
      .insert(notificationEvents)
      .values({ key })
      .onConflictDoNothing()
      .returning();
    if (inserted.length) {
      await tx.insert(notification).values({
        userId: row.userId,
        title: "Lesson available",
        body: row.title,
        href:
          "/intern/learning/" +
          row.lessonId +
          "?enrollment=" +
          row.enrollmentId,
      });
      notices++;
    }
  }
  return notices;
}

export async function processCommunications(db: GradmyDb, now = new Date()) {
  return db.transaction(async (tx) => {
    await lockStaffChanges(tx);
    await serializeAdmissions(tx);
    const due = await tx
      .select()
      .from(announcements)
      .where(
        and(
          eq(announcements.draft, false),
          lte(announcements.scheduledAt, now),
          isNull(announcements.publishedAt),
          isNull(announcements.archivedAt),
        ),
      )
      .orderBy(asc(announcements.scheduledAt))
      .limit(50);
    let sent = 0;
    for (const item of due) {
      const [active] = await tx
        .select({ id: user.id })
        .from(user)
        .where(
          and(
            eq(user.id, item.authorId),
            eq(user.status, "active"),
            eq(user.emailVerified, true),
          ),
        );
      let allowed = Boolean(active);
      if (allowed && item.batchId) {
        try {
          await canManageBatch(tx, item.authorId, item.batchId);
        } catch (error) {
          if (!(error instanceof AdmissionError)) throw error;
          allowed = false;
        }
      } else if (allowed) {
        const [admin] = await tx
          .select()
          .from(roleGrant)
          .where(
            and(
              eq(roleGrant.userId, item.authorId),
              eq(roleGrant.role, "admin"),
            ),
          );
        allowed = Boolean(admin);
      }
      if (allowed) {
        await publish(tx, item, now);
        sent++;
      } else
        await tx
          .update(announcements)
          .set({ archivedAt: now })
          .where(eq(announcements.id, item.id));
    }
    const reminders = await reminderRows(tx, now);
    let reminded = 0;
    for (const row of reminders) {
      const key = [row.kind, row.id, row.person, row.deadline].join("/");
      const inserted = await tx
        .insert(notificationEvents)
        .values({ key })
        .onConflictDoNothing()
        .returning();
      if (inserted.length) {
        await tx.insert(notification).values({
          userId: row.person,
          title: row.kind + " deadline approaching",
          body: row.title + " · Due " + row.deadline,
        });
        reminded++;
      }
    }
    return {
      announcements: sent,
      reminders: reminded,
      lessonReleases: await sendLessonReleases(tx, now),
    };
  });
}

export async function scheduleAnnouncement(
  db: GradmyDb,
  actor: string,
  id: string,
  scheduledAt: Date,
  mentor: boolean,
  batchId?: string,
  now = new Date(),
) {
  const save = async (tx: GradmyTransaction) => {
    const [item] = await tx
      .update(announcements)
      .set({ draft: false, scheduledAt })
      .where(
        and(
          eq(announcements.id, id),
          eq(announcements.draft, true),
          isNull(announcements.archivedAt),
          isNull(announcements.publishedAt),
          mentor
            ? and(
                eq(announcements.batchId, batchId!),
                eq(announcements.authorId, actor),
              )
            : undefined,
        ),
      )
      .returning();
    if (!item) throw new AdmissionError("Draft announcement unavailable.");
    if (scheduledAt <= now) await publish(tx, item, now);
    else
      await audit(
        tx,
        actor,
        item.draft ? "announcement.drafted" : "announcement.scheduled",
        "announcement",
        id,
      );
  };
  if (mentor) {
    if (!batchId) throw new AdmissionError("Choose an assigned batch.");
    return staffChange(db, actor, batchId, save);
  }
  return adminChange(db, actor, save);
}
