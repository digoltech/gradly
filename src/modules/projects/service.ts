import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { GradmyDb, GradmyTransaction } from "@/db/runtime";
import {
  batches,
  enrollments,
  internProfiles,
  notification,
  projectActivity,
  projectAttempts,
  projectEvaluations,
  projectMembers,
  projectMilestones,
  projects,
  projectTemplates,
  workFiles,
  type Contribution,
} from "@/db/schema";
import { AdmissionError } from "@/modules/admissions/rules";
import {
  adminChange,
  applicantChange,
  audit,
} from "@/modules/admissions/service";
import { addDays, localClock } from "@/modules/daily/attendance";
import {
  participating,
  staffChange,
  type DailyDb,
} from "@/modules/daily/scope";
import { linkAllowed } from "@/modules/evaluation/rules";

type Template = typeof projectTemplates.$inferSelect;
type TemplateInput = Omit<
  typeof projectTemplates.$inferInsert,
  "id" | "seriesId" | "version" | "createdBy" | "createdAt"
>;
type Project = typeof projects.$inferSelect;

export async function saveTemplate(
  db: GradmyDb,
  actor: string,
  input: TemplateInput,
  previous?: string,
) {
  return adminChange(db, actor, async (tx) => {
    const [source] = previous
      ? await tx
          .select()
          .from(projectTemplates)
          .where(eq(projectTemplates.id, previous))
      : [];
    if (previous && !source) throw new AdmissionError("Template unavailable.");
    const [latest] = source
      ? await tx
          .select({ version: projectTemplates.version })
          .from(projectTemplates)
          .where(eq(projectTemplates.seriesId, source.seriesId))
          .orderBy(desc(projectTemplates.version))
          .limit(1)
      : [];
    const [template] = await tx
      .insert(projectTemplates)
      .values({
        ...input,
        createdBy: actor,
        seriesId: source?.seriesId,
        version: (latest?.version ?? 0) + 1,
      })
      .returning();
    await audit(
      tx,
      actor,
      "project.template_version_created",
      "project_template",
      template.id,
    );
    return template.id;
  });
}

type ProjectInput = {
  templateId: string;
  batchId: string;
  title: string;
  instructions: string;
  startsOn: string;
  dueOn: string;
  members: { enrollmentId: string; responsibility: string }[];
  publish: boolean;
};

export async function createProject(
  db: GradmyDb,
  actor: string,
  input: ProjectInput,
) {
  return staffChange(db, actor, input.batchId, async (tx, batch) => {
    const { members, publish, ...fields } = input;
    const ids = [...new Set(members.map((x) => x.enrollmentId))];
    if (!ids.length || ids.length !== members.length)
      throw new AdmissionError("Select distinct enrolled team members.");
    const [template] = await tx
      .select()
      .from(projectTemplates)
      .where(eq(projectTemplates.id, input.templateId));
    if (!template) throw new AdmissionError("Choose a project template.");
    if (
      input.startsOn < batch.startsOn ||
      input.dueOn > batch.endsOn ||
      input.startsOn > input.dueOn ||
      template.milestones.some(
        (m) => addDays(input.startsOn, m.offset) > input.dueOn,
      )
    )
      throw new AdmissionError(
        "Project and milestone dates must fit the batch schedule.",
      );
    const roster = await projectRoster(tx, input.batchId);
    if (
      ids.some(
        (id) =>
          !roster.some(
            (row) =>
              row.id === id &&
              row.start <= input.startsOn &&
              row.end >= input.dueOn,
          ),
      )
    )
      throw new AdmissionError(
        "Every member must be eligible in this batch for the project dates.",
      );
    const [project] = await tx
      .insert(projects)
      .values({ ...fields, state: publish ? "assigned" : "draft" })
      .returning();
    await tx
      .insert(projectMembers)
      .values(members.map((member) => ({ projectId: project.id, ...member })));
    await tx.insert(projectMilestones).values(
      template.milestones.map((milestone, index) => ({
        title: milestone.title,
        projectId: project.id,
        dueOn: addDays(project.startsOn, milestone.offset),
        position: index + 1,
      })),
    );
    if (publish)
      await alertMembers(
        tx,
        project,
        "New project assigned",
        project.title + " · Due " + project.dueOn,
      );
    await audit(
      tx,
      actor,
      publish ? "project.assigned" : "project.drafted",
      "project",
      project.id,
    );
    return project.id;
  });
}

export async function projectRoster(db: DailyDb, batchId: string) {
  return db
    .select({
      id: enrollments.id,
      name: internProfiles.name,
      userId: internProfiles.userId,
      start: enrollments.startsOn,
      end: enrollments.endsOn,
    })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(
      and(
        eq(enrollments.batchId, batchId),
        inArray(enrollments.state, participating),
      ),
    )
    .orderBy(asc(internProfiles.name), asc(enrollments.id));
}

export async function projectScope(
  db: DailyDb,
  actor: string,
  projectId: string,
  enrollmentId?: string,
) {
  const [row] = await db
    .select({
      project: projects,
      member: projectMembers,
      enrollment: enrollments,
      zone: batches.timeZone,
      mentor: batches.mentorId,
    })
    .from(projectMembers)
    .innerJoin(projects, eq(projects.id, projectMembers.projectId))
    .innerJoin(batches, eq(batches.id, projects.batchId))
    .innerJoin(enrollments, eq(enrollments.id, projectMembers.enrollmentId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(
      and(
        eq(projects.id, projectId),
        eq(internProfiles.userId, actor),
        enrollmentId
          ? eq(projectMembers.enrollmentId, enrollmentId)
          : undefined,
      ),
    );
  if (!row || row.project.state === "draft")
    throw new AdmissionError("Project unavailable.");
  return row;
}
export function projectWritable(
  scope: Awaited<ReturnType<typeof projectScope>>,
  now: Date,
) {
  const { project, enrollment, zone } = scope;
  const day = localClock(now, zone).day;
  return (
    ["assigned", "in_progress", "revision_requested"].includes(project.state) &&
    project.batchId === enrollment.batchId &&
    participating.some((state) => state === enrollment.state) &&
    day >= project.startsOn &&
    day >= enrollment.startsOn &&
    day <= enrollment.endsOn &&
    day <= (project.revisionDueOn ?? project.dueOn)
  );
}

async function alertMembers(
  tx: GradmyTransaction,
  project: Project,
  title: string,
  body = project.title,
) {
  const recipients = await tx
    .selectDistinct({ userId: internProfiles.userId })
    .from(projectMembers)
    .innerJoin(enrollments, eq(enrollments.id, projectMembers.enrollmentId))
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(eq(projectMembers.projectId, project.id));
  if (recipients.length)
    await tx
      .insert(notification)
      .values(recipients.map(({ userId }) => ({ userId, title, body })));
}
async function activity(
  tx: GradmyTransaction,
  projectId: string,
  actorId: string,
  kind: typeof projectActivity.$inferSelect.kind,
  body: string,
  link?: string,
) {
  if (link && !linkAllowed(link))
    throw new AdmissionError("Use a valid HTTPS or HTTP reference.");
  await tx
    .insert(projectActivity)
    .values({ projectId, actorId, kind, body, link });
}

async function staffProject<T>(
  db: GradmyDb,
  actor: string,
  batchId: string,
  projectId: string,
  run: (tx: GradmyTransaction, project: Project, zone: string) => Promise<T>,
) {
  return staffChange(db, actor, batchId, async (tx, batch) => {
    const [project] = await tx
      .select()
      .from(projects)
      .where(and(eq(projects.id, projectId), eq(projects.batchId, batch.id)));
    if (!project) throw new AdmissionError("Project unavailable.");
    return run(tx, project, batch.timeZone);
  });
}

export async function projectStatus(
  db: GradmyDb,
  actor: string,
  batchId: string,
  projectId: string,
  publish: boolean,
) {
  return staffProject(db, actor, batchId, projectId, async (tx, project) => {
    if (publish ? project.state !== "draft" : project.state !== "completed")
      throw new AdmissionError("This project cannot change to that state.");
    if (publish) {
      const roster = await projectRoster(tx, batchId);
      const members = await tx
        .select()
        .from(projectMembers)
        .where(eq(projectMembers.projectId, projectId));
      if (
        members.some(
          (member) =>
            !roster.some(
              (x) =>
                x.id === member.enrollmentId &&
                x.start <= project.startsOn &&
                x.end >= project.dueOn,
            ),
        )
      )
        throw new AdmissionError(
          "All project members must still be eligible for the project dates.",
        );
    }
    await tx
      .update(projects)
      .set({ state: publish ? "assigned" : "archived" })
      .where(eq(projects.id, projectId));
    if (publish)
      await alertMembers(
        tx,
        project,
        "New project assigned",
        project.title + " · Due " + project.dueOn,
      );
    await audit(
      tx,
      actor,
      publish ? "project.assigned" : "project.archived",
      "project",
      project.id,
    );
  });
}

export async function internUpdate(
  db: GradmyDb,
  actor: string,
  id: string,
  kind: "update" | "blocker",
  body: string,
  link?: string,
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const scope = await projectScope(tx, actor, id);
    if (!projectWritable(scope, now))
      throw new AdmissionError("This project is closed for updates.");
    await activity(tx, id, actor, kind, body, link);
    if (scope.project.state === "assigned")
      await tx
        .update(projects)
        .set({ state: "in_progress" })
        .where(eq(projects.id, id));
    if (kind === "blocker" && scope.mentor)
      await tx.insert(notification).values({
        userId: scope.mentor,
        title: "Project blocker",
        body: scope.project.title,
      });
  });
}

export async function mentorActivity(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
  body: string,
  blockerId?: string,
) {
  return staffProject(db, actor, batchId, id, async (tx, project) => {
    if (["draft", "archived"].includes(project.state))
      throw new AdmissionError("This project does not accept activity.");
    if (blockerId) {
      const changed = await tx
        .update(projectActivity)
        .set({ resolvedAt: new Date(), resolution: body, resolvedBy: actor })
        .where(
          and(
            eq(projectActivity.id, blockerId),
            eq(projectActivity.projectId, id),
            eq(projectActivity.kind, "blocker"),
            sql`${projectActivity.resolvedAt} is null`,
          ),
        )
        .returning({ id: projectActivity.id });
      if (!changed.length)
        throw new AdmissionError("This blocker is no longer open.");
      await audit(
        tx,
        actor,
        "project.blocker_resolved",
        "project_activity",
        blockerId,
      );
    } else await activity(tx, id, actor, "comment", body);
    await alertMembers(
      tx,
      project,
      blockerId ? "Project blocker resolved" : "New mentor comment",
    );
  });
}

export async function recordMilestone(
  db: GradmyDb,
  actor: string,
  id: string,
  milestoneId: string,
  state: typeof projectMilestones.$inferSelect.state,
  staff?: { batchId: string; dueOn: string; ownerId: string | null },
  now = new Date(),
) {
  const save = async (
    tx: GradmyTransaction,
    project: Project,
    memberId?: string,
  ) => {
    const [item] = await tx
      .select()
      .from(projectMilestones)
      .where(
        and(
          eq(projectMilestones.id, milestoneId),
          eq(projectMilestones.projectId, id),
        ),
      );
    if (
      !item ||
      ["archived", "completed", "submitted"].includes(project.state) ||
      (item.ownerId && memberId && item.ownerId !== memberId)
    )
      throw new AdmissionError("This milestone is unavailable for editing.");
    if (staff) {
      if (staff.dueOn < project.startsOn || staff.dueOn > project.dueOn)
        throw new AdmissionError(
          "Milestone deadline must fit the project dates.",
        );
      if (staff.ownerId) {
        const [owner] = await tx
          .select()
          .from(projectMembers)
          .where(
            and(
              eq(projectMembers.projectId, id),
              eq(projectMembers.enrollmentId, staff.ownerId),
            ),
          );
        if (!owner)
          throw new AdmissionError("Select a member of this project.");
      }
    }
    const dueOn = staff?.dueOn ?? item.dueOn,
      ownerId = staff ? staff.ownerId : item.ownerId;
    if (
      state === item.state &&
      dueOn === item.dueOn &&
      ownerId === item.ownerId
    )
      return;
    await tx
      .update(projectMilestones)
      .set({ state, dueOn, ownerId })
      .where(eq(projectMilestones.id, item.id));
    const changes = [
      state !== item.state
        ? "Status changed from " +
          item.state.replaceAll("_", " ") +
          " to " +
          state.replaceAll("_", " ")
        : "",
      dueOn !== item.dueOn
        ? "Deadline changed from " + item.dueOn + " to " + dueOn
        : "",
    ];
    if (ownerId !== item.ownerId) {
      const members = await tx
        .select({ id: enrollments.id, name: internProfiles.name })
        .from(enrollments)
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(
          inArray(
            enrollments.id,
            [ownerId, item.ownerId].filter((id): id is string => Boolean(id)),
          ),
        );
      const name = (id: string | null) =>
        members.find((member) => member.id === id)?.name ?? "entire team";
      changes.push(
        "Owner changed from " + name(item.ownerId) + " to " + name(ownerId),
      );
    }
    await activity(
      tx,
      id,
      actor,
      "milestone",
      item.title + " · " + changes.filter(Boolean).join(" · "),
    );
    if (project.state === "assigned" && state !== "pending")
      await tx
        .update(projects)
        .set({ state: "in_progress" })
        .where(eq(projects.id, id));
    await audit(
      tx,
      actor,
      "project.milestone_updated",
      "project_milestone",
      item.id,
    );
  };
  if (staff)
    return staffProject(db, actor, staff.batchId, id, (tx, project) =>
      save(tx, project),
    );
  return applicantChange(db, actor, async (tx) => {
    const scope = await projectScope(tx, actor, id);
    if (!projectWritable(scope, now))
      throw new AdmissionError("Project is closed for updates.");
    return save(tx, scope.project, scope.member.enrollmentId);
  });
}

export async function submitProject(
  db: GradmyDb,
  actor: string,
  id: string,
  submission: { note: string; links: string[]; fileIds: string[] },
  now = new Date(),
) {
  return applicantChange(db, actor, async (tx) => {
    const scope = await projectScope(tx, actor, id),
      project = scope.project;
    if (project.state === "submitted") return;
    if (!projectWritable(scope, now))
      throw new AdmissionError("The project submission window is closed.");
    const [template] = await tx
      .select()
      .from(projectTemplates)
      .where(eq(projectTemplates.id, project.templateId));
    const files = [...new Set(submission.fileIds)],
      links = [...new Set(submission.links)];
    if (
      links.some((x) => !linkAllowed(x)) ||
      (template.requireLink && !links.length) ||
      (template.requireFile && !files.length) ||
      (!submission.note && !links.length && !files.length)
    )
      throw new AdmissionError(
        "Include the required project files, links or submission notes.",
      );
    if (files.length) {
      const clean = await tx
        .select({ id: workFiles.id })
        .from(workFiles)
        .where(
          and(
            eq(workFiles.projectId, id),
            eq(workFiles.status, "clean"),
            inArray(workFiles.id, files),
          ),
        );
      if (clean.length !== files.length)
        throw new AdmissionError(
          "Every selected file must have a clean scan in this project.",
        );
    }
    const [previous] = await tx
      .select()
      .from(projectAttempts)
      .where(eq(projectAttempts.projectId, id))
      .orderBy(desc(projectAttempts.number))
      .limit(1);
    await tx.insert(projectAttempts).values({
      projectId: id,
      submittedBy: actor,
      number: (previous?.number ?? 0) + 1,
      note: submission.note,
      links,
      fileIds: files,
    });
    await tx
      .update(projects)
      .set({ state: "submitted" })
      .where(eq(projects.id, id));
    await activity(
      tx,
      id,
      actor,
      "submission",
      "Submitted for project review.",
    );
    if (scope.mentor)
      await tx.insert(notification).values({
        userId: scope.mentor,
        title: "Project ready for review",
        body: project.title,
      });
    await audit(tx, actor, "project.submitted", "project", id);
  });
}

type Review = {
  demoAt: Date | null;
  demoRecord: string;
  points: number[];
  feedback: string;
  privateNote: string;
  contributions: Contribution[];
  revisionBy: string | null;
  publish: boolean;
};
export async function evaluateProject(
  db: GradmyDb,
  actor: string,
  batchId: string,
  id: string,
  attemptId: string,
  review: Review,
  now = new Date(),
) {
  return staffProject(db, actor, batchId, id, async (tx, project, zone) => {
    const [attempt] = await tx
      .select()
      .from(projectAttempts)
      .where(eq(projectAttempts.projectId, id))
      .orderBy(desc(projectAttempts.number))
      .limit(1);
    if (project.state !== "submitted" || attempt?.id !== attemptId)
      throw new AdmissionError("Review the latest submitted attempt.");
    const [[template], members] = await Promise.all([
      tx
        .select()
        .from(projectTemplates)
        .where(eq(projectTemplates.id, project.templateId)),
      tx.select().from(projectMembers).where(eq(projectMembers.projectId, id)),
    ]);
    const total = template.rubric.reduce((sum, item) => sum + item.max, 0);
    if (
      review.points.length !== template.rubric.length ||
      template.rubric.some(
        (item, index) =>
          !Number.isInteger(review.points[index]) ||
          review.points[index] < 0 ||
          review.points[index] > item.max,
      )
    )
      throw new AdmissionError(
        "Enter marks within every rubric criterion’s range.",
      );
    if (
      members.length !== review.contributions.length ||
      members.some(
        (m) =>
          review.contributions.filter(
            (c) =>
              c.enrollmentId === m.enrollmentId &&
              Number.isInteger(c.points) &&
              c.points >= 0 &&
              c.points <= total,
          ).length !== 1,
      )
    )
      throw new AdmissionError(
        "Enter valid contribution marks for every project member.",
      );
    if (review.revisionBy && review.revisionBy < localClock(now, zone).day)
      throw new AdmissionError("Choose a revision deadline today or later.");
    if (
      review.publish &&
      (!review.feedback || (!review.revisionBy && !review.demoRecord))
    )
      throw new AdmissionError(
        "Add shared feedback and a demo or viva record for approval.",
      );
    const values = {
      reviewerId: actor,
      demoAt: review.demoAt,
      demoRecord: review.demoRecord,
      rubric: template.rubric.map((item, index) => ({
        label: item.label,
        points: review.points[index],
      })),
      marks: review.points.reduce((sum, points) => sum + points, 0),
      feedback: review.feedback,
      privateNote: review.privateNote,
      contributions: review.contributions,
      revisionBy: review.revisionBy,
      publishedAt: review.publish ? now : null,
      updatedAt: now,
    };
    await tx
      .insert(projectEvaluations)
      .values({ attemptId, ...values })
      .onConflictDoUpdate({
        target: projectEvaluations.attemptId,
        set: values,
        setWhere: sql`${projectEvaluations.publishedAt} is null`,
      });
    if (review.publish) {
      const state = review.revisionBy ? "revision_requested" : "completed";
      await tx
        .update(projects)
        .set({ state, revisionDueOn: review.revisionBy })
        .where(eq(projects.id, id));
      await activity(
        tx,
        id,
        actor,
        "review",
        review.revisionBy ? "Revision requested." : "Project approved.",
      );
      await alertMembers(
        tx,
        project,
        review.revisionBy
          ? "Project revision requested"
          : "Project results published",
        project.title +
          (review.revisionBy ? " · Due " + review.revisionBy : ""),
      );
      await audit(tx, actor, "project." + state, "project_attempt", attemptId);
    }
  });
}

export function projectTotal(template: Pick<Template, "rubric">) {
  return template.rubric.reduce((sum, item) => sum + item.max, 0);
}
