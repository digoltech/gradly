import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  batches,
  enrollments,
  internProfiles,
  projectActivity,
  projectAttempts,
  projectEvaluations,
  projectMembers,
  projectMilestones,
  projects,
  projectState,
  projectTemplates,
  user,
  workFiles,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { StatusBadge } from "@/components/status-badge";
import { inputClass } from "@/components/ui/field";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import { AdmissionError, id } from "@/modules/admissions/rules";
import { assignedBatchIds } from "@/modules/daily/learning";
import { localClock } from "@/modules/daily/attendance";
import { loadInternPage, Meta, Panel, SafeMarkdown } from "@/modules/daily/ui";
import { PrivateUpload, TaskDownload } from "@/modules/daily/task-file";
import { projectAction } from "./actions";
import {
  projectRoster,
  projectScope,
  projectTotal,
  projectWritable,
} from "./service";
import { Checkbox } from "@/components/ui/checkbox";
import { BackLink } from "@/components/back-link";

type Role = "admin" | "mentor";
const format = (state: string) => state.replaceAll("_", " ");
const states = options(["pending", "in_progress", "completed"]);
const none = { value: "", label: "All" };
const utc = (date: Date | null | undefined) => date?.toISOString().slice(0, 16);

function ProjectTable({
  list,
  link,
  context,
  empty,
  scopeFilters,
}: {
  list: {
    project: typeof projects.$inferSelect;
    done: number;
    total: number;
  }[];
  link: (id: string) => string;
  context: string;
  empty: string;
  scopeFilters?: React.ReactNode;
}) {
  return (
    <DataTable
      title="Project records"
      context={context}
      scopeFilters={scopeFilters}
      filterKeys={scopeFilters ? [] : ["status"]}
      columns={[
        { key: "title", label: "Project" },
        { key: "status", label: "Status", status: true },
        { key: "done", label: "Completed milestones" },
        { key: "total", label: "Total milestones" },
        { key: "due", label: "Due date" },
      ]}
      rows={list.map(({ project, done, total }) => ({
        id: project.id,
        href: link(project.id),
        cells: {
          title: project.title,
          status: format(project.state),
          done,
          total,
          due: project.revisionDueOn ?? project.dueOn,
        },
      }))}
      empty={empty}
    />
  );
}

export async function ProjectIndex({
  role,
  selected,
  batchId,
  status,
  issue,
  create = false,
}: {
  role?: Role;
  selected?: string;
  batchId?: string;
  status?: string;
  issue?: string;
  create?: boolean;
}) {
  const db = getDb();
  if (!role) {
    const { choice, picker } = await loadInternPage(
      selected,
      "/intern/projects",
    );
    const list = await db
      .select({
        project: projects,
        done: sql<number>`count(*) filter (where ${projectMilestones.state}='completed')::int`,
        total: sql<number>`count(${projectMilestones.id})::int`,
      })
      .from(projectMembers)
      .innerJoin(projects, eq(projects.id, projectMembers.projectId))
      .leftJoin(projectMilestones, eq(projectMilestones.projectId, projects.id))
      .where(
        and(
          eq(projectMembers.enrollmentId, choice.id),
          inArray(projects.state, [
            "assigned",
            "in_progress",
            "submitted",
            "revision_requested",
            "completed",
            "archived",
          ]),
        ),
      )
      .groupBy(projects.id)
      .orderBy(asc(projects.dueOn), asc(projects.id))
      .limit(100);
    return (
      <>
        <PageHeader title="Projects" context={[choice.label]} />
        {picker}
        {list.length ? (
          <ul className="task-grid">
            {list.map(({ project, done, total }) => (
              <li key={project.id}>
                <Link
                  href={`/intern/projects/${project.id}?enrollment=${choice.id}`}
                  className="task-card"
                  data-overdue={project.state === "revision_requested"}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-semibold">{project.title}</span>
                    <StatusBadge status={format(project.state)} />
                  </span>
                  <span className="text-sm text-muted-foreground">
                    Due {project.revisionDueOn ?? project.dueOn} · {done} of{" "}
                    {total} milestones
                  </span>
                  <ProgressBar
                    value={done}
                    max={total}
                    label={`${project.title} milestones`}
                  />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="No projects yet"
            description="Projects your mentor assigns to this enrollment show up here."
          />
        )}
      </>
    );
  }

  const actor = await requireWorkspace(role);
  const choices = await assignedBatchIds(db, actor.id, role === "admin");
  const choice = batchId ? choices.find((x) => x.id === batchId) : choices[0];
  if (batchId && !choice) notFound();
  const base = "/" + role + "/projects";
  if (!choice)
    return (
      <PageHeader
        title="Projects"
        description="Assign a batch before creating projects."
      />
    );
  const picker = (
    <form method="get" className="table-scope-filters">
      <Select
        name="batch"
        label="Batch"
        value={choice.id}
        options={choices.map((x) => ({ value: x.id, label: x.label }))}
      />
      {!create && (
        <>
          <Select
            name="status"
            label="Status"
            value={status}
            options={[none, ...options(projectState.enumValues)]}
          />
          <Select
            name="issue"
            label="Progress filter"
            value={issue}
            options={[
              none,
              { value: "blockers", label: "Open blockers" },
              { value: "overdue", label: "Overdue milestones" },
            ]}
          />
        </>
      )}
      <Button variant="secondary" type="submit">
        Apply filters
      </Button>
    </form>
  );
  if (create) {
    const [templates, roster, [batch]] = await Promise.all([
      db
        .select({
          id: projectTemplates.id,
          name: projectTemplates.name,
          version: projectTemplates.version,
        })
        .from(projectTemplates)
        .orderBy(asc(projectTemplates.name), desc(projectTemplates.version))
        .limit(100),
      projectRoster(db, choice.id),
      db.select().from(batches).where(eq(batches.id, choice.id)),
    ]);
    return (
      <>
        <PageHeader title="Create project" description={choice.label} />
        <div className="surface p-4">
          <div className="table-filter-row">{picker}</div>
        </div>
        {!templates.length || !roster.length ? (
          <Panel>
            <p>
              Create a template and enroll at least one intern before assigning
              work.
            </p>
          </Panel>
        ) : (
          <AdmissionForm action={projectAction} label="Save project">
            <Meta intent="create" fields={{ batchId: batch.id }} />
            <Select
              name="templateId"
              label="Template version"
              options={templates.map((x) => ({
                value: x.id,
                label: x.name + " · Version " + x.version,
              }))}
              required
            />
            <Text name="title" label="Project title" required />
            <Text
              name="instructions"
              label="Project-specific instructions"
              area
              required
            />
            <div className="grid gap-3 sm:grid-cols-2">
              <Text
                name="startsOn"
                label="Start date"
                type="date"
                value={batch.startsOn}
                required
              />
              <Text
                name="dueOn"
                label="Final due date"
                type="date"
                value={batch.endsOn}
                required
              />
            </div>
            <h2 className="font-semibold">Members and responsibilities</h2>
            <p className="text-sm">
              Select one intern for an individual project or several for a
              shared project.
            </p>
            {roster.map((member) => (
              <div
                className="grid gap-2 rounded-lg border border-border p-3"
                key={member.id}
              >
                <Checkbox
                  name="member"
                  value={member.id}
                  label={<>{member.name}</>}
                />
                <Text
                  name={"role-" + member.id}
                  label={"Responsibility for " + member.name}
                />
              </div>
            ))}
            <Checkbox name="publish" label="Assign project now" />
          </AdmissionForm>
        )}
      </>
    );
  }

  const [batch] = await db
    .select()
    .from(batches)
    .where(eq(batches.id, choice.id));
  const today = localClock(new Date(), batch.timeZone).day;
  const selectedStatus = projectState.enumValues.find(
    (value) => value === status,
  );
  const list = await db
    .select({
      project: projects,
      done: sql<number>`count(*) filter (where ${projectMilestones.state}='completed')::int`,
      total: sql<number>`count(${projectMilestones.id})::int`,
    })
    .from(projects)
    .leftJoin(projectMilestones, eq(projectMilestones.projectId, projects.id))
    .where(
      and(
        eq(projects.batchId, choice.id),
        selectedStatus ? eq(projects.state, selectedStatus) : undefined,
        issue === "blockers"
          ? sql`exists (select 1 from ${projectActivity} where ${projectActivity.projectId}=${projects.id}
        and ${projectActivity.kind}='blocker' and ${projectActivity.resolvedAt} is null)`
          : undefined,
      ),
    )
    .groupBy(projects.id)
    .having(
      issue === "overdue"
        ? sql`count(*) filter (where ${projectMilestones.state}<>'completed' and ${projectMilestones.dueOn}<${today}::date)>0`
        : undefined,
    )
    .orderBy(asc(projects.dueOn), asc(projects.id))
    .limit(100);
  return (
    <>
      <PageHeader title="Projects" description={choice.label} />
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href={base + "/new?batch=" + choice.id}>Create project</Link>
        </Button>
        {role === "admin" && (
          <Button asChild variant="outline">
            <Link href="/admin/project-library">Project library</Link>
          </Button>
        )}
      </div>
      <ProjectTable
        scopeFilters={picker}
        key={JSON.stringify([choice.id, status, issue])}
        list={list}
        context={[
          choice.label,
          selectedStatus && format(selectedStatus),
          issue === "blockers"
            ? "Open blockers"
            : issue === "overdue"
              ? "Overdue milestones"
              : "",
        ]
          .filter(Boolean)
          .join(" · ")}
        link={(id) => `${base}/${id}`}
        empty="No matching projects."
      />
    </>
  );
}

export async function ProjectDetail({
  projectId,
  role,
  selected,
  area = "overview",
}: {
  projectId: string;
  role?: Role;
  selected?: string;
  area?: "overview" | "review" | "submissions";
}) {
  if (!id.safeParse(projectId).success) notFound();
  const db = getDb(),
    now = new Date();
  const record = role
    ? await (async () => {
        const actor = await requireWorkspace(role);
        const [record] = await db
          .select({ project: projects, zone: batches.timeZone })
          .from(projects)
          .innerJoin(batches, eq(batches.id, projects.batchId))
          .where(
            and(
              eq(projects.id, projectId),
              role === "mentor" ? eq(batches.mentorId, actor.id) : undefined,
            ),
          );
        return record
          ? { ...record, enrollmentId: undefined, canWrite: false }
          : undefined;
      })()
    : await (async () => {
        const { actor, choice } = await loadInternPage(
          selected,
          "/intern/projects",
        );
        try {
          const scope = await projectScope(db, actor.id, projectId, choice.id);
          return {
            ...scope,
            enrollmentId: scope.member.enrollmentId,
            canWrite: projectWritable(scope, now),
          };
        } catch (error) {
          if (error instanceof AdmissionError) notFound();
          throw error;
        }
      })();
  if (!record) notFound();
  const { project, zone, enrollmentId, canWrite } = record;
  const [[template], milestones, members, events, attempts] = await Promise.all(
    [
      db
        .select()
        .from(projectTemplates)
        .where(eq(projectTemplates.id, project.templateId)),
      db
        .select()
        .from(projectMilestones)
        .where(eq(projectMilestones.projectId, projectId))
        .orderBy(asc(projectMilestones.position)),
      db
        .select({
          id: projectMembers.enrollmentId,
          name: internProfiles.name,
          responsibility: projectMembers.responsibility,
        })
        .from(projectMembers)
        .innerJoin(enrollments, eq(enrollments.id, projectMembers.enrollmentId))
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .where(eq(projectMembers.projectId, projectId))
        .orderBy(asc(internProfiles.name)),
      db
        .select({ event: projectActivity, author: user.name })
        .from(projectActivity)
        .innerJoin(user, eq(user.id, projectActivity.actorId))
        .where(eq(projectActivity.projectId, projectId))
        .orderBy(desc(projectActivity.createdAt), desc(projectActivity.id))
        .limit(80),
      db
        .select()
        .from(projectAttempts)
        .where(eq(projectAttempts.projectId, projectId))
        .orderBy(desc(projectAttempts.number)),
    ],
  );
  const today = localClock(now, zone).day;
  const home = role ? "/" + role + "/projects" : "/intern/projects";
  const path = home + "/" + projectId;
  const query = enrollmentId ? "?enrollment=" + enrollmentId : "";
  const reviewFields = { projectId, batchId: project.batchId };
  const staffEdits =
    role && !["completed", "archived", "submitted"].includes(project.state);

  if (area !== "overview") {
    const attemptIds = attempts.map((x) => x.id);
    const published = attemptIds.length
      ? await db
          .select({
            attemptId: projectEvaluations.attemptId,
            marks: projectEvaluations.marks,
            feedback: projectEvaluations.feedback,
            contributions: projectEvaluations.contributions,
            rubric: projectEvaluations.rubric,
            demoRecord: projectEvaluations.demoRecord,
            revisionBy: projectEvaluations.revisionBy,
          })
          .from(projectEvaluations)
          .where(
            and(
              inArray(projectEvaluations.attemptId, attemptIds),
              isNotNull(projectEvaluations.publishedAt),
            ),
          )
      : [];
    const files =
      area === "submissions" && canWrite
        ? await db
            .select({ id: workFiles.id, name: workFiles.fileName })
            .from(workFiles)
            .where(
              and(
                eq(workFiles.projectId, projectId),
                eq(workFiles.status, "clean"),
              ),
            )
            .orderBy(desc(workFiles.createdAt))
            .limit(30)
        : [];
    const latest = attempts[0];
    const [draft] =
      role && latest && project.state === "submitted"
        ? await db
            .select()
            .from(projectEvaluations)
            .where(eq(projectEvaluations.attemptId, latest.id))
        : [];
    return (
      <>
        <PageHeader
          title={area === "review" ? "Project review" : "Project submissions"}
          description={project.title}
        />
        <BackLink href={path + query}>Back to project</BackLink>
        {canWrite && area === "submissions" && (
          <>
            <Panel>
              <h2 className="font-semibold">Required deliverables</h2>
              <SafeMarkdown body={template.deliverables} />
            </Panel>
            <PrivateUpload scope={{ projectId }} />
            <AdmissionForm action={projectAction} label="Submit project">
              <Meta intent="submission" fields={{ projectId }} />
              <Text name="note" label="Submission note" area />
              <Text
                name="links"
                label="Repository, demo or document links (one per line)"
                area
              />
              {files.map((file) => (
                <Checkbox
                  key={file.id}
                  name="file"
                  value={file.id}
                  label={<>{file.name}</>}
                />
              ))}
            </AdmissionForm>
          </>
        )}
        {!attempts.length && <p>No final submissions yet.</p>}
        {attempts.map((attempt) => {
          const evaluation = published.find((x) => x.attemptId === attempt.id);
          const individual = evaluation?.contributions.find(
            (x) => x.enrollmentId === enrollmentId,
          );
          return (
            <Panel key={attempt.id}>
              <h2 className="font-semibold">Attempt {attempt.number}</h2>
              <p className="whitespace-pre-wrap">{attempt.note}</p>
              {attempt.links.map((link) => (
                <a
                  key={link}
                  className="break-all font-semibold text-primary hover:underline"
                  href={link}
                  target="_blank"
                  rel="noreferrer"
                >
                  {link}
                </a>
              ))}
              {attempt.fileIds.map((fileId, index) => (
                <TaskDownload
                  key={fileId}
                  workFileId={fileId}
                  label={"Download file " + (index + 1)}
                />
              ))}
              {evaluation && (
                <>
                  <p className="font-semibold">
                    {evaluation.revisionBy
                      ? "Revision due " + evaluation.revisionBy
                      : "Approved"}{" "}
                    · {evaluation.marks}/{projectTotal(template)}
                  </p>
                  <p className="whitespace-pre-wrap">{evaluation.feedback}</p>
                  <p>{evaluation.demoRecord}</p>
                  <ul>
                    {template.rubric.map((criterion, i) => (
                      <li key={i}>
                        {criterion.label} · {evaluation.rubric[i]?.points}/
                        {criterion.max}
                      </li>
                    ))}
                  </ul>
                  {individual && (
                    <p>
                      Your contribution · {individual.points}/
                      {projectTotal(template)} · {individual.feedback}
                    </p>
                  )}
                  {role &&
                    evaluation.contributions.map((item) => (
                      <p key={item.enrollmentId}>
                        {members.find((x) => x.id === item.enrollmentId)?.name}{" "}
                        · {item.points}/{projectTotal(template)} ·{" "}
                        {item.feedback}
                      </p>
                    ))}
                </>
              )}
            </Panel>
          );
        })}
        {role && latest && project.state === "submitted" && (
          <AdmissionForm action={projectAction} label="Save evaluation">
            <Meta
              intent="evaluation"
              fields={{ ...reviewFields, attemptId: latest.id }}
            />
            <Text
              name="demoAt"
              label="Demo or viva date and time (UTC)"
              type="datetime-local"
              value={utc(draft?.demoAt)}
            />
            <Text
              name="demoRecord"
              label="Demo or viva record"
              value={draft?.demoRecord}
              area
            />
            {template.rubric.map((criterion, i) => (
              <label className="grid gap-1.5 text-sm" key={i}>
                {criterion.label} (0 to {criterion.max})
                <input
                  className={inputClass}
                  type="number"
                  name="mark"
                  min={0}
                  max={criterion.max}
                  defaultValue={draft?.rubric[i]?.points}
                  required
                />
              </label>
            ))}
            <h2 className="font-semibold">Individual contributions</h2>
            {members.map((member) => {
              const marks = draft?.contributions.find(
                (x) => x.enrollmentId === member.id,
              );
              return (
                <div
                  key={member.id}
                  className="grid gap-2 rounded-lg border border-border p-4"
                >
                  <input type="hidden" name="member" value={member.id} />
                  <Text
                    name={"points-" + member.id}
                    label={
                      member.name +
                      " contribution marks out of " +
                      projectTotal(template)
                    }
                    type="number"
                    value={marks?.points}
                    required
                  />
                  <Text
                    name={"feedback-" + member.id}
                    label={"Feedback for " + member.name}
                    value={marks?.feedback}
                    area
                  />
                </div>
              );
            })}
            <Text
              name="feedback"
              label="Feedback for the team"
              value={draft?.feedback}
              area
            />
            <Text
              name="privateNote"
              label="Internal reviewer notes"
              value={draft?.privateNote}
              area
            />
            <Text
              name="revisionBy"
              label="Revision deadline (leave blank to approve)"
              type="date"
              value={draft?.revisionBy}
            />
            <Checkbox name="publish" label="Publish evaluation to the team" />
          </AdmissionForm>
        )}
      </>
    );
  }

  const done = milestones.filter((item) => item.state === "completed").length;
  const percent = milestones.length
    ? Math.round((done / milestones.length) * 100)
    : 0;
  const nextMilestone = milestones.find((item) => item.state !== "completed");
  return (
    <>
      <PageHeader
        title={project.title}
        breadcrumbs={[
          { label: "Projects", href: home + query },
          { label: project.title },
        ]}
        context={[
          template.name,
          `Due ${project.revisionDueOn ?? project.dueOn}`,
        ]}
        actions={<StatusBadge status={format(project.state)} />}
      />
      {project.state !== "draft" && (
        <nav aria-label="Project pages" className="tool-links">
          <Link href={path + query} aria-current="page">
            Overview
          </Link>
          <Link href={path + (role ? "/review" : "/submissions") + query}>
            {role ? "Review submissions" : "Submissions and feedback"}
          </Link>
        </nav>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <SignatureCard
          tone="carbon"
          eyebrow="Project progress"
          value={`${percent}%`}
          meta={
            nextMilestone
              ? `Next: ${nextMilestone.title} · due ${nextMilestone.dueOn}`
              : milestones.length
                ? "All milestones complete"
                : "No milestones yet"
          }
          progress={{
            value: done,
            max: milestones.length,
            label: "Milestones complete",
          }}
        />
        <SectionCard title="Team" headingLevel={2}>
          <ul className="grid gap-3">
            {members.map((member) => (
              <li key={member.id} className="flex items-center gap-3">
                <span className="workspace-avatar" aria-hidden="true">
                  {member.name
                    .split(/\s+/)
                    .map((x) => x[0])
                    .slice(0, 2)
                    .join("")
                    .toUpperCase()}
                </span>
                <span className="grid min-w-0">
                  <span className="truncate font-semibold">{member.name}</span>
                  <span className="truncate text-sm text-muted-foreground">
                    {member.responsibility || "Team member"}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </SectionCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        <div className="grid gap-4">
          <SectionCard
            title="Milestones"
            description={`${done} of ${milestones.length} complete`}
            headingLevel={2}
          >
            {milestones.length ? (
              <ol className="milestone-list">
                {milestones.map((item) => {
                  const late = item.dueOn < today && item.state !== "completed";
                  const editable =
                    staffEdits ||
                    (canWrite &&
                      (!item.ownerId || item.ownerId === enrollmentId));
                  return (
                    <li key={item.id} data-state={item.state}>
                      <span className="milestone-dot" aria-hidden="true" />
                      <div className="grid min-w-0 gap-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="font-semibold">{item.title}</h3>
                          <StatusBadge
                            status={late ? "overdue" : format(item.state)}
                          />
                        </div>
                        <p className="text-sm text-muted-foreground">
                          Due {item.dueOn}
                          {item.ownerId
                            ? ` · ${members.find((x) => x.id === item.ownerId)?.name}`
                            : " · Whole team"}
                        </p>
                        {editable && (
                          <details className="milestone-edit">
                            <summary>Update status</summary>
                            <AdmissionForm
                              action={projectAction}
                              label="Save milestone"
                              bare
                            >
                              <Meta
                                intent="milestone"
                                fields={{
                                  projectId,
                                  milestoneId: item.id,
                                  batchId: role ? project.batchId : "",
                                }}
                              />
                              <Select
                                name="state"
                                label="Milestone status"
                                value={item.state}
                                options={states}
                                required
                              />
                              {role && (
                                <>
                                  <Text
                                    name="dueOn"
                                    label="Milestone due date"
                                    type="date"
                                    value={item.dueOn}
                                    required
                                  />
                                  <Select
                                    name="ownerId"
                                    label="Milestone owner"
                                    value={item.ownerId ?? ""}
                                    options={[
                                      { value: "", label: "Entire team" },
                                      ...members.map((x) => ({
                                        value: x.id,
                                        label: x.name,
                                      })),
                                    ]}
                                  />
                                </>
                              )}
                            </AdmissionForm>
                          </details>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">
                No milestones yet.
              </p>
            )}
          </SectionCard>
          <SectionCard
            title="Brief"
            description={`${template.stack} · ${template.category} · ${template.difficulty}`}
            headingLevel={2}
          >
            <SafeMarkdown
              body={template.description + "\n\n" + template.goals}
            />
            <SafeMarkdown body={project.instructions} />
            {template.references && <SafeMarkdown body={template.references} />}
          </SectionCard>
        </div>
        <div className="grid gap-4">
          {role && ["draft", "completed"].includes(project.state) && (
            <AdmissionForm
              action={projectAction}
              label={
                project.state === "draft" ? "Assign project" : "Archive project"
              }
            >
              <Meta
                intent="visibility"
                fields={{
                  ...reviewFields,
                  publish: project.state === "draft" ? "on" : "",
                }}
              />
            </AdmissionForm>
          )}
          {canWrite && (
            <AdmissionForm action={projectAction} label="Post update">
              <Meta intent="update" fields={{ projectId }} />
              <h2 className="text-lg font-semibold">Post an update</h2>
              <Select
                name="kind"
                label="Activity type"
                value="update"
                options={options(["update", "blocker"])}
                required
              />
              <Text name="body" label="Progress or blocker" area required />
              <Text name="link" label="Reference link" type="url" />
            </AdmissionForm>
          )}
          {role && !["draft", "archived"].includes(project.state) && (
            <AdmissionForm action={projectAction} label="Post mentor comment">
              <Meta intent="mentor-activity" fields={reviewFields} />
              <Text name="body" label="Mentor comment" area required />
            </AdmissionForm>
          )}
          <SectionCard title="Activity" headingLevel={2}>
            {events.length ? (
              <ol className="activity-feed">
                {events.map(({ event, author }) => (
                  <li key={event.id} data-kind={event.kind}>
                    <div className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{author}</span>
                      <StatusBadge
                        status={
                          event.kind === "blocker"
                            ? event.resolvedAt
                              ? "resolved"
                              : "blocked"
                            : event.kind
                        }
                      />
                      <span className="text-xs text-muted-foreground">
                        {event.createdAt.toISOString().slice(0, 10)}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap text-sm">{event.body}</p>
                    {event.link && (
                      <a
                        className="break-all text-sm font-semibold text-primary hover:underline"
                        href={event.link}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open reference
                        <span className="sr-only"> (opens in a new tab)</span>
                      </a>
                    )}
                    {event.resolution && (
                      <p className="text-sm text-muted-foreground">
                        Resolved · {event.resolution}
                      </p>
                    )}
                    {role &&
                      project.state !== "archived" &&
                      event.kind === "blocker" &&
                      !event.resolvedAt && (
                        <AdmissionForm
                          action={projectAction}
                          label="Resolve blocker"
                          bare
                        >
                          <Meta
                            intent="mentor-activity"
                            fields={{ ...reviewFields, blockerId: event.id }}
                          />
                          <Text name="body" label="Resolution" required />
                        </AdmissionForm>
                      )}
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-muted-foreground">No activity yet.</p>
            )}
          </SectionCard>
        </div>
      </div>
    </>
  );
}
