import Link from "next/link";
import { notFound } from "next/navigation";
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  ne,
  sql,
} from "drizzle-orm";
import { getDb } from "@/db";
import {
  allocations,
  assignmentAttempts,
  assignmentReviews,
  assignments,
  assignmentUploads,
  enrollments,
  internProfiles,
  lessons,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/page-header";
import { KeyValueList } from "@/components/key-value-list";
import { SectionCard } from "@/components/section-card";
import { StatusBadge } from "@/components/status-badge";
import { EmptyState } from "@/components/empty-state";
import { SignatureCard } from "@/components/signature-card";
import { formatDate } from "@/lib/dates";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import { day, id } from "@/modules/admissions/rules";
import { dailyIntern, dailyStaff } from "./actions";
import { localClock } from "./attendance";
import { assignedBatchIds } from "./learning";
import { Meta, Panel, SafeMarkdown, loadInternPage } from "./ui";
import { TaskDownload, TaskUpload } from "./task-file";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableCheckboxGroup } from "@/components/ui/checkbox-search";
import { FormSection } from "@/components/form-section";
import { CaretLeftIcon } from "@phosphor-icons/react/dist/ssr/CaretLeft";
import { CaretRightIcon } from "@phosphor-icons/react/dist/ssr/CaretRight";
import { FolderSimpleIcon } from "@phosphor-icons/react/dist/ssr/FolderSimple";

const display = (state: string) => state.replaceAll("_", " ");
const utc = (date: Date | undefined | null) => date?.toISOString().slice(0, 16);
const empty = { label: "All", value: "" };
const dayMs = 86_400_000;
const fileSize = (bytes: number) =>
  bytes >= 1_048_576
    ? `${(bytes / 1_048_576).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;
/** "Due in 3 days" / "Due tomorrow" / "Overdue by 2 days", for urgency copy. */
function dueText(deadline: Date, now: Date) {
  const diff = deadline.getTime() - now.getTime();
  if (diff < 0) {
    const days = Math.max(1, Math.floor(-diff / dayMs));
    return `Overdue by ${days} ${days === 1 ? "day" : "days"}`;
  }
  const days = Math.floor(diff / dayMs);
  return days === 0
    ? "Due today"
    : days === 1
      ? "Due tomorrow"
      : `Due in ${days} days`;
}

export async function InternAssignments({
  selected,
  allocationId,
}: {
  selected?: string;
  allocationId?: string;
}) {
  const { choice, picker } = await loadInternPage(
    selected,
    "/intern/assignments",
  );
  if (allocationId && !id.safeParse(allocationId).success) notFound();
  const db = getDb(),
    now = new Date();
  const rows = await db
    .select({ allocation: allocations, assignment: assignments })
    .from(allocations)
    .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
    .where(
      and(
        eq(allocations.enrollmentId, choice.id),
        ne(assignments.status, "draft"),
        lte(assignments.opensAt, now),
        allocationId ? eq(allocations.id, allocationId) : undefined,
      ),
    )
    .orderBy(asc(assignments.dueAt), asc(assignments.id))
    .limit(100);
  if (!allocationId) {
    const items = rows.map(({ assignment, allocation }) => {
      const deadline = allocation.revisionDueAt ?? assignment.dueAt;
      const open =
        ["assigned", "draft", "revision"].includes(allocation.status) &&
        assignment.status !== "archived";
      return {
        assignment,
        allocation,
        deadline,
        open,
        overdue: open && deadline < now && assignment.status === "published",
      };
    });
    const todo = items
      .filter((x) => x.open)
      .toSorted((a, b) => a.deadline.getTime() - b.deadline.getTime());
    const review = items.filter((x) =>
      ["submitted", "under_review"].includes(x.allocation.status),
    );
    const done = items.filter((x) => !todo.includes(x) && !review.includes(x));
    const next = todo[0];
    const href = (allocationId: string) =>
      `/intern/assignments/${allocationId}?enrollment=${choice.id}`;
    const card = (x: (typeof items)[number]) => (
      <li key={x.allocation.id}>
        <Link
          href={href(x.allocation.id)}
          className="task-card"
          data-overdue={x.overdue}
        >
          <span className="flex items-start justify-between gap-3">
            <span className="font-semibold">{x.assignment.title}</span>
            <StatusBadge
              status={x.overdue ? "overdue" : display(x.allocation.status)}
            />
          </span>
          <span className="text-sm text-muted-foreground">
            {x.open
              ? dueText(x.deadline, now)
              : `Due ${formatDate(x.deadline, choice.zone)}`}{" "}
            · {x.assignment.maxMarks} marks
          </span>
        </Link>
      </li>
    );
    const group = (title: string, list: typeof items, emptyText: string) => (
      <section className="grid gap-3" aria-label={title}>
        <h2 className="text-section">
          {title}{" "}
          <span className="text-base font-semibold text-muted-foreground tabular-nums">
            {list.length}
          </span>
        </h2>
        {list.length ? (
          <ul className="task-grid">{list.map(card)}</ul>
        ) : (
          <p className="text-sm text-muted-foreground">{emptyText}</p>
        )}
      </section>
    );
    return (
      <>
        <PageHeader title="Assignments" context={[choice.label]} />
        {picker}
        {!items.length ? (
          <EmptyState
            title="No assignments yet"
            description="Your mentor hasn't released any assignments for this enrollment."
          />
        ) : (
          <>
            {next && (
              <SignatureCard
                tone={next.overdue ? "orange" : "blue"}
                eyebrow={next.overdue ? "Overdue" : "Next due"}
                title={next.assignment.title}
                meta={`${dueText(next.deadline, now)} · ${formatDate(next.deadline, choice.zone)} · ${next.assignment.maxMarks} marks`}
                action={{
                  href: href(next.allocation.id),
                  label:
                    next.allocation.status === "revision"
                      ? "Revise submission"
                      : next.allocation.status === "draft"
                        ? "Continue draft"
                        : "Start assignment",
                }}
              />
            )}
            {group("To do", todo, "Nothing to do right now.")}
            {group("In review", review, "Nothing waiting for your mentor.")}
            {group("Completed", done, "Completed work shows up here.")}
          </>
        )}
      </>
    );
  }
  const row = rows[0];
  if (!row) notFound();
  const { allocation, assignment } = row,
    deadline = allocation.revisionDueAt ?? assignment.dueAt;
  const [attempts, uploads] = await Promise.all([
    db
      .select({
        attempt: assignmentAttempts,
        marks: assignmentReviews.marks,
        feedback: assignmentReviews.feedback,
        revision: assignmentReviews.revision,
        publishedAt: assignmentReviews.publishedAt,
      })
      .from(assignmentAttempts)
      .leftJoin(
        assignmentReviews,
        and(
          eq(assignmentReviews.attemptId, assignmentAttempts.id),
          isNotNull(assignmentReviews.publishedAt),
        ),
      )
      .where(eq(assignmentAttempts.allocationId, allocation.id))
      .orderBy(desc(assignmentAttempts.number)),
    db
      .select()
      .from(assignmentUploads)
      .where(eq(assignmentUploads.allocationId, allocation.id))
      .orderBy(desc(assignmentUploads.createdAt))
      .limit(10),
  ]);
  const today = localClock(now, choice.zone).day;
  const canSubmit =
    ["assigned", "draft", "revision"].includes(allocation.status) &&
    ["upcoming", "active", "extended"].includes(choice.state) &&
    today >= choice.start &&
    today <= choice.end &&
    assignment.batchId === choice.batchId &&
    assignment.status === "published" &&
    (deadline >= now || assignment.allowLate);
  const clean = uploads.find(
    (x) =>
      x.status === "clean" &&
      !attempts.some((a) => a.attempt.uploadId === x.id),
  );
  const overdue =
    ["assigned", "draft", "revision"].includes(allocation.status) &&
    deadline < now;
  return (
    <>
      <PageHeader
        title={assignment.title}
        breadcrumbs={[
          {
            label: "Assignments",
            href: `/intern/assignments?enrollment=${choice.id}`,
          },
          { label: assignment.title },
        ]}
        context={[
          `Due ${formatDate(deadline, choice.zone)}`,
          `${assignment.maxMarks} marks`,
        ]}
        actions={
          <StatusBadge
            status={overdue ? "overdue" : display(allocation.status)}
          />
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
        <div className="grid gap-4">
          <SectionCard title="Instructions">
            <SafeMarkdown body={assignment.instructions} />
            {assignment.referenceUrl && (
              <div>
                <Button asChild variant="outline">
                  <a
                    href={assignment.referenceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open reference
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </Button>
              </div>
            )}
          </SectionCard>
          <SectionCard title="Rubric">
            <SafeMarkdown body={assignment.rubric} />
          </SectionCard>
        </div>
        <div className="grid gap-4 lg:sticky lg:top-24">
          <SignatureCard
            tone={overdue ? "orange" : "blue"}
            eyebrow={overdue ? "Overdue" : "Due"}
            headingLevel={2}
            title={formatDate(deadline, choice.zone)}
            meta={`${overdue ? dueText(deadline, now) : ["assigned", "draft", "revision"].includes(allocation.status) ? dueText(deadline, now) : display(allocation.status)} · ${attempts.length} of ${assignment.attemptLimit} attempts used`}
          />
          {canSubmit && (
            <SectionCard
              title="Your submission"
              description="Save a draft any time, then submit when you're ready for review."
            >
              {assignment.deliverable === "file" && (
                <>
                  <TaskUpload
                    allocationId={allocation.id}
                    pendingId={
                      uploads.find(
                        (x) => x.status === "pending" && x.expiresAt > now,
                      )?.id
                    }
                  />
                  {clean && (
                    <p className="status-panel" role="status">
                      {clean.fileName} passed scanning.
                    </p>
                  )}
                </>
              )}
              <AdmissionForm
                bare
                action={dailyIntern}
                label="Save draft"
                variant="secondary"
                actions={
                  <Button type="submit" name="submit" value="on">
                    Submit for review
                  </Button>
                }
              >
                <Meta intent="attempt" fields={{ allocation: allocation.id }} />
                <Text
                  name="body"
                  label={
                    assignment.deliverable === "link"
                      ? "Submission link"
                      : assignment.deliverable === "text"
                        ? "Your submission"
                        : "Optional submission note"
                  }
                  value={allocation.draft}
                  area={assignment.deliverable !== "link"}
                  type={assignment.deliverable === "link" ? "url" : "text"}
                />
              </AdmissionForm>
            </SectionCard>
          )}
          {!canSubmit &&
            ["assigned", "draft", "revision"].includes(allocation.status) && (
              <p className="status-panel">
                Submissions are closed for this assignment.
              </p>
            )}
          <SectionCard title="Details" headingLevel={2}>
            <KeyValueList
              items={[
                {
                  label: "Submit as",
                  value: (
                    <span className="capitalize">{assignment.deliverable}</span>
                  ),
                },
                {
                  label: "Difficulty",
                  value: (
                    <span className="capitalize">{assignment.difficulty}</span>
                  ),
                },
                { label: "Marks", value: `${assignment.maxMarks}` },
                {
                  label: "Late work",
                  value: assignment.allowLate
                    ? "Accepted after the deadline"
                    : "Not accepted after the deadline",
                },
              ]}
            />
          </SectionCard>
        </div>
      </div>
      {attempts.length > 0 && (
        <section className="grid gap-3" aria-labelledby="attempt-history">
          <h2 id="attempt-history" className="text-section">
            Attempt history
          </h2>
          {attempts.map((item) => (
            <SectionCard
              key={item.attempt.id}
              headingLevel={3}
              title={`Attempt ${item.attempt.number}`}
              description={`${formatDate(item.attempt.createdAt, choice.zone)}${item.attempt.late ? " · Submitted late" : ""}`}
              action={
                item.publishedAt ? (
                  <StatusBadge
                    status={item.revision ? "revision requested" : "accepted"}
                  />
                ) : (
                  <StatusBadge status="submitted" />
                )
              }
            >
              {item.attempt.body && (
                <p className="whitespace-pre-wrap break-words">
                  {item.attempt.body}
                </p>
              )}
              {item.attempt.uploadId && (
                <div>
                  <TaskDownload documentId={item.attempt.uploadId} />
                </div>
              )}
              {item.publishedAt && (
                <div className="grid gap-1 rounded-xl bg-muted p-4">
                  <p className="font-semibold">
                    Mentor feedback
                    {item.marks !== null
                      ? ` · ${item.marks}/${assignment.maxMarks} marks`
                      : ""}
                  </p>
                  <p className="whitespace-pre-wrap text-sm">{item.feedback}</p>
                </div>
              )}
            </SectionCard>
          ))}
        </section>
      )}
    </>
  );
}

type Role = "admin" | "mentor";
export async function AssignmentStaff({
  role,
  batchId,
  assignmentId,
}: {
  role: Role;
  batchId?: string;
  assignmentId?: string;
}) {
  const actor = await requireWorkspace(role),
    db = getDb();
  const batches = await assignedBatchIds(db, actor.id, role === "admin");
  const newAssignment = assignmentId === "new";
  if (assignmentId && !newAssignment && !id.safeParse(assignmentId).success)
    notFound();
  const [assignment] =
    assignmentId && !newAssignment && batches.length
      ? await db
          .select()
          .from(assignments)
          .where(
            and(
              eq(assignments.id, assignmentId),
              inArray(
                assignments.batchId,
                batches.map((row) => row.id),
              ),
            ),
          )
      : [];
  if (assignmentId && !newAssignment && !assignment) notFound();
  const selected = assignment
    ? batches.find((x) => x.id === assignment.batchId)
    : batchId
      ? batches.find((x) => x.id === batchId)
      : batches[0];
  if (batchId && !selected) notFound();
  const base = `/${role}/assignments`;
  if (!selected)
    return (
      <PageHeader
        title="Assignments"
        description="A batch is needed before creating assignments."
      />
    );
  if (!assignmentId) {
    const all = await db
      .select({
        work: assignments,
        count: sql<number>`count(${allocations.id})::int`,
        submitted: sql<number>`count(${allocations.id}) filter (where ${allocations.status} in ('submitted','under_review'))::int`,
        reviewed: sql<number>`count(${allocations.id}) filter (where ${allocations.status} in ('accepted','revision'))::int`,
        overdue: sql<number>`count(${allocations.id}) filter (where ${assignments.status}='published' and ${allocations.status} in ('assigned','draft','revision') and coalesce(${allocations.revisionDueAt},${assignments.dueAt})<now())::int`,
      })
      .from(assignments)
      .leftJoin(allocations, eq(allocations.assignmentId, assignments.id))
      .where(eq(assignments.batchId, selected.id))
      .groupBy(assignments.id)
      .orderBy(desc(assignments.createdAt))
      .limit(100);
    return (
      <>
        <PageHeader
          title="Assignments"
          description={selected.label}
          actions={
            <Button asChild variant="secondary">
              <Link href={`${base}/new?batch=${selected.id}`}>
                New assignment
              </Link>
            </Button>
          }
        />

        <DataTable
          key={selected.id}
          title="Batch assignments"
          context={selected.label}
          scopeFilters={
            <form className="table-scope-filters">
              <Select
                name="batch"
                label="Batch"
                value={selected.id}
                options={batches.map((x) => ({ value: x.id, label: x.label }))}
              />
              <Button type="submit" variant="secondary">
                Apply filters
              </Button>
            </form>
          }
          filterKeys={["status"]}
          columns={[
            { key: "title", label: "Assignment" },
            { key: "status", label: "Status", status: true },
            { key: "allocated", label: "Allocated" },
            { key: "submitted", label: "To review" },
            { key: "reviewed", label: "Reviewed" },
            { key: "overdue", label: "Overdue" },
          ]}
          rows={all.map(({ work, count, submitted, reviewed, overdue }) => ({
            id: work.id,
            href: `${base}/${work.id}`,
            cells: {
              title: work.title,
              status: work.status,
              allocated: count,
              submitted,
              reviewed,
              overdue,
            },
          }))}
          empty="No assignments in this batch."
        />
      </>
    );
  }
  const [roster, nodes] = await Promise.all([
    db
      .select({ id: enrollments.id, name: internProfiles.name })
      .from(enrollments)
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .where(
        and(
          eq(enrollments.batchId, selected.id),
          inArray(enrollments.state, ["upcoming", "active", "extended"]),
        ),
      )
      .orderBy(asc(internProfiles.name))
      .limit(1000),
    selected.curriculumId
      ? db
          .select({ id: lessons.id, title: lessons.title })
          .from(lessons)
          .where(eq(lessons.curriculumId, selected.curriculumId))
          .orderBy(asc(lessons.week), asc(lessons.day), asc(lessons.position))
      : [],
  ]);
  const editable = !assignment || assignment.status === "draft";
  return (
    <>
      <PageHeader
        title={assignment?.title ?? "New assignment"}
        description={selected.label}
        breadcrumbs={[
          { label: "Assignments", href: `${base}?batch=${selected.id}` },
          { label: assignment?.title ?? "New assignment" },
        ]}
        actions={
          assignment ? <StatusBadge status={assignment.status} /> : undefined
        }
      />
      {assignment?.status === "archived" ? (
        <Panel>
          <p>Archived assignment</p>
          <SafeMarkdown body={assignment.instructions} />
        </Panel>
      ) : (
        <AdmissionForm
          action={dailyStaff}
          label={editable ? "Save assignment" : "Update assignment"}
          sticky
          note={
            editable
              ? "Drafts stay hidden from interns until you publish."
              : "Published rules are fixed."
          }
        >
          <Meta
            intent="assignment"
            fields={{
              assignmentId: assignment?.id ?? "",
              batchId: selected.id,
            }}
          />
          {!editable && (
            <p className="status-panel">
              Published rules and allocations are fixed. You can extend the
              deadline or archive the assignment.
            </p>
          )}
          <FormSection
            title="Brief"
            description="What interns read when they open the assignment."
            columns={1}
          >
            <Text
              label="Title"
              name="title"
              value={assignment?.title}
              required
            />
            <Text
              label="Instructions"
              name="instructions"
              area
              rows={8}
              value={assignment?.instructions}
              required
            />
            <Select
              name="lessonId"
              label="Linked lesson"
              value={assignment?.lessonId ?? ""}
              options={[
                { value: "", label: "No linked lesson" },
                ...nodes.map((x) => ({ value: x.id, label: x.title })),
              ]}
            />
            <Text
              name="referenceUrl"
              label="Reference link"
              type="url"
              value={assignment?.referenceUrl}
            />
          </FormSection>
          <FormSection
            title="Submission and grading"
            description="How interns hand in work and how you mark it."
          >
            <Select
              name="deliverable"
              label="Deliverable"
              value={assignment?.deliverable ?? "text"}
              options={options(["text", "link", "file"])}
              required
            />
            <Select
              name="difficulty"
              label="Difficulty"
              value={assignment?.difficulty ?? "beginner"}
              options={options(["beginner", "intermediate", "advanced"])}
              required
            />
            <Text
              name="maxMarks"
              label="Maximum marks"
              value={assignment?.maxMarks ?? 100}
              type="number"
              required
            />
            <Text
              name="attemptLimit"
              label="Attempt limit"
              value={assignment?.attemptLimit ?? 2}
              type="number"
              required
            />
            <div className="form-wide">
              <Text
                name="rubric"
                label="Rubric"
                area
                value={assignment?.rubric}
                required
              />
            </div>
          </FormSection>
          <FormSection title="Schedule" description="Times are in UTC.">
            <Text
              name="opensAt"
              type="datetime-local"
              label="Open date and time (UTC)"
              value={utc(assignment?.opensAt)}
              required
            />
            <Text
              name="dueAt"
              type="datetime-local"
              label="Due date and time (UTC)"
              value={utc(assignment?.dueAt)}
              required
            />
            <div className="form-wide">
              <Checkbox
                name="allowLate"
                defaultChecked={assignment?.allowLate}
                label="Accept late submissions"
              />
            </div>
          </FormSection>
          {editable && (
            <FormSection
              title="Allocation"
              description={`${roster.length} active ${roster.length === 1 ? "intern" : "interns"} in ${selected.label}.`}
              columns={1}
            >
              <SearchableCheckboxGroup
                legend="Interns to allocate"
                hint="Leave all unchecked to assign the whole batch."
                name="enrollment"
                items={roster.map((x) => ({ value: x.id, label: x.name }))}
              />
            </FormSection>
          )}
          <FormSection
            title="Status"
            description={
              editable
                ? "Publishing releases the assignment on its open date."
                : "Archive to close the assignment."
            }
          >
            <Select
              name="mode"
              label="Assignment status"
              value={assignment?.status ?? "draft"}
              options={options(
                editable ? ["draft", "published"] : ["published", "archived"],
              )}
              required
            />
          </FormSection>
        </AdmissionForm>
      )}
    </>
  );
}

export async function ReviewQueue({
  role,
  batchId,
  assignmentId,
  status,
  after,
  before,
  attemptId,
}: {
  role: Role;
  batchId?: string;
  assignmentId?: string;
  status?: string;
  after?: string;
  before?: string;
  attemptId?: string;
}) {
  const actor = await requireWorkspace(role),
    db = getDb(),
    batches = await assignedBatchIds(db, actor.id, role === "admin");
  if (batchId && !batches.some((x) => x.id === batchId)) notFound();
  if (attemptId && !id.safeParse(attemptId).success) notFound();
  if (!batches.length)
    return (
      <PageHeader title="Review queue" description="No assigned batches." />
    );
  const selected = batchId ? [batchId] : batches.map((x) => x.id);
  const work = await db
    .select({ id: assignments.id, title: assignments.title })
    .from(assignments)
    .where(inArray(assignments.batchId, selected))
    .orderBy(asc(assignments.title))
    .limit(250);
  // Scope shared by the queue table, the detail lookup and previous/next navigation.
  const scopeFilters = [
    inArray(assignments.batchId, selected),
    id.safeParse(assignmentId).success
      ? eq(assignments.id, assignmentId!)
      : undefined,
    day.safeParse(after).success
      ? gte(assignmentAttempts.createdAt, new Date(after!))
      : undefined,
    day.safeParse(before).success
      ? sql`${assignmentAttempts.createdAt} < (${before!}::date + interval '1 day')`
      : undefined,
  ];
  const statusFilter =
    status === "submitted"
      ? eq(allocations.status, "submitted")
      : status === "under_review"
        ? eq(allocations.status, "under_review")
        : status === "published"
          ? isNotNull(assignmentReviews.publishedAt)
          : undefined;
  const scopeParams = new URLSearchParams(
    Object.entries({
      batch: batchId,
      assignment: assignmentId,
      status,
      after,
      before,
    }).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
  const qs = scopeParams.size ? `?${scopeParams}` : "";
  const rows = await db
    .select({
      attempt: assignmentAttempts,
      assignment: assignments,
      allocation: allocations,
      name: internProfiles.name,
      review: assignmentReviews,
    })
    .from(assignmentAttempts)
    .innerJoin(allocations, eq(allocations.id, assignmentAttempts.allocationId))
    .innerJoin(assignments, eq(assignments.id, allocations.assignmentId))
    .innerJoin(
      enrollments,
      and(
        eq(enrollments.id, allocations.enrollmentId),
        eq(enrollments.batchId, assignments.batchId),
      ),
    )
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .leftJoin(
      assignmentReviews,
      eq(assignmentReviews.attemptId, assignmentAttempts.id),
    )
    .where(
      and(
        ...scopeFilters,
        attemptId ? eq(assignmentAttempts.id, attemptId) : statusFilter,
      ),
    )
    .orderBy(desc(assignmentAttempts.createdAt))
    .limit(100);
  if (!attemptId)
    return (
      <>
        <PageHeader title="Assignment review queue" />

        <DataTable
          key={JSON.stringify([batchId, assignmentId, status, after, before])}
          title="Recent submissions"
          scopeFilters={
            <form className="table-scope-filters">
              <Select
                name="batch"
                label="Batch"
                value={batchId}
                options={[
                  empty,
                  ...batches.map((x) => ({ value: x.id, label: x.label })),
                ]}
              />
              <Select
                name="assignment"
                label="Assignment"
                value={assignmentId}
                options={[
                  empty,
                  ...work.map((x) => ({ value: x.id, label: x.title })),
                ]}
              />
              <Select
                name="status"
                label="Review status"
                value={status}
                options={[
                  empty,
                  ...options(["submitted", "under_review", "published"]),
                ]}
              />
              <Text name="after" label="From date" type="date" value={after} />
              <Text name="before" label="To date" type="date" value={before} />
              <Button type="submit" variant="secondary" className="self-end">
                Apply filters
              </Button>
            </form>
          }
          context={[
            batches.find((batch) => batch.id === batchId)?.label,
            work.find((item) => item.id === assignmentId)?.title,
            status && display(status),
            after && `From ${after}`,
            before && `Through ${before}`,
          ]
            .filter(Boolean)
            .join(" · ")}
          columns={[
            { key: "name", label: "Intern" },
            { key: "assignment", label: "Assignment" },
            { key: "attempt", label: "Attempt" },
            { key: "created", label: "Submitted" },
            { key: "status", label: "Review status", status: true },
          ]}
          rows={rows.map((row) => ({
            id: row.attempt.id,
            href: `/${role}/reviews/${row.attempt.id}${qs}`,
            cells: {
              name: row.name,
              assignment: row.assignment.title,
              attempt: row.attempt.number,
              created: formatDate(row.attempt.createdAt),
              status: row.review?.publishedAt
                ? "Published"
                : row.review
                  ? "Review draft"
                  : "Awaiting review",
            },
            sortValues: { created: row.attempt.createdAt.toISOString() },
          }))}
          empty="No matching submissions."
        />
      </>
    );
  const row = rows[0];
  if (!row) notFound();
  const [[latest], order, [file]] = await Promise.all([
    db
      .select({ id: assignmentAttempts.id })
      .from(assignmentAttempts)
      .where(eq(assignmentAttempts.allocationId, row.allocation.id))
      .orderBy(desc(assignmentAttempts.number))
      .limit(1),
    // The queue in oldest-first order, for previous/next.
    db
      .select({
        id: assignmentAttempts.id,
        createdAt: assignmentAttempts.createdAt,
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
      .leftJoin(
        assignmentReviews,
        eq(assignmentReviews.attemptId, assignmentAttempts.id),
      )
      .where(and(...scopeFilters, statusFilter))
      .orderBy(asc(assignmentAttempts.createdAt), asc(assignmentAttempts.id))
      .limit(500),
    row.attempt.uploadId
      ? db
          .select({
            fileName: assignmentUploads.fileName,
            bytes: assignmentUploads.bytes,
          })
          .from(assignmentUploads)
          .where(
            and(
              eq(assignmentUploads.id, row.attempt.uploadId),
              eq(assignmentUploads.allocationId, row.allocation.id),
            ),
          )
          .limit(1)
      : [],
  ]);
  const at = row.attempt.createdAt.getTime();
  const isEarlier = (x: (typeof order)[number]) =>
    x.createdAt.getTime() < at ||
    (x.createdAt.getTime() === at && x.id < row.attempt.id);
  const previous = order.filter(isEarlier).at(-1),
    next = order.find((x) => x.id !== row.attempt.id && !isEarlier(x));
  const position = order.findIndex((x) => x.id === row.attempt.id);
  const link = (attempt: string) => `/${role}/reviews/${attempt}${qs}`;
  const reviewState = row.review?.publishedAt
    ? row.review.revision
      ? "revision requested"
      : "accepted"
    : row.review
      ? "draft"
      : "pending";
  const initials = row.name
    .split(/\s+/)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const rubric = (
    <details className="review-rubric" open>
      <summary>
        Rubric
        <span className="font-normal text-muted-foreground">
          {" "}
          · {row.assignment.maxMarks} marks
        </span>
      </summary>
      <div className="pt-3">
        <SafeMarkdown body={row.assignment.rubric} />
      </div>
    </details>
  );
  return (
    <>
      <PageHeader
        title={row.assignment.title}
        breadcrumbs={[
          { label: "Review queue", href: `/${role}/reviews${qs}` },
          { label: `${row.name} · Attempt ${row.attempt.number}` },
        ]}
        context={[
          row.name,
          `Attempt ${row.attempt.number} of ${row.assignment.attemptLimit}`,
          `Submitted ${formatDate(row.attempt.createdAt)}`,
        ]}
        actions={
          <StatusBadge
            status={reviewState === "pending" ? "awaiting review" : reviewState}
          />
        }
      />
      <nav className="review-pager" aria-label="Review queue navigation">
        {previous ? (
          <Button asChild variant="outline">
            <Link href={link(previous.id)} rel="prev">
              <CaretLeftIcon size={16} aria-hidden="true" />
              Previous<span className="sr-only"> submission</span>
            </Link>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            <CaretLeftIcon size={16} aria-hidden="true" />
            Previous
          </Button>
        )}
        <p className="text-sm text-muted-foreground">
          {position >= 0 ? (
            <>
              <span className="hidden sm:inline">Submission </span>
              <span className="font-semibold text-foreground tabular-nums">
                {position + 1}
              </span>{" "}
              of <span className="tabular-nums">{order.length}</span>
              <span className="hidden sm:inline"> · oldest first</span>
            </>
          ) : (
            "Not in the current queue filter"
          )}
        </p>
        {next ? (
          <Button asChild variant="outline">
            <Link href={link(next.id)} rel="next">
              Next<span className="sr-only"> submission</span>
              <CaretRightIcon size={16} aria-hidden="true" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" disabled>
            Next
            <CaretRightIcon size={16} aria-hidden="true" />
          </Button>
        )}
      </nav>
      <div className="review-layout">
        <div className="grid min-w-0 gap-4">
          <SectionCard
            title="Submission"
            action={
              row.attempt.late ? <StatusBadge status="late" /> : undefined
            }
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="workspace-avatar" aria-hidden="true">
                {initials}
              </span>
              <span className="grid min-w-0">
                <span className="truncate font-semibold">{row.name}</span>
                <span className="text-sm text-muted-foreground">
                  Submitted {formatDate(row.attempt.createdAt)} · Attempt{" "}
                  {row.attempt.number}
                </span>
              </span>
            </div>
            {row.attempt.body ? (
              <p className="whitespace-pre-wrap break-words border-t border-border pt-4">
                {row.attempt.body}
              </p>
            ) : (
              <p className="border-t border-border pt-4 text-sm text-muted-foreground">
                No written note.
              </p>
            )}
            {row.attempt.uploadId && (
              <div className="review-file">
                <FolderSimpleIcon
                  size={22}
                  aria-hidden="true"
                  className="shrink-0 text-primary"
                />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">
                    {file?.fileName ?? "Submitted file"}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {file ? `${fileSize(file.bytes)} · ` : ""}Passed scanning
                  </span>
                </span>
                <TaskDownload documentId={row.attempt.uploadId} />
              </div>
            )}
          </SectionCard>
          <details className="section-card">
            <summary className="cursor-pointer font-semibold">
              Assignment brief
            </summary>
            <div className="mt-3">
              <SafeMarkdown body={row.assignment.instructions} />
            </div>
          </details>
        </div>
        <div className="review-panel">
          {row.review?.publishedAt ? (
            <SectionCard title="Published result">
              <KeyValueList
                items={[
                  {
                    label: "Outcome",
                    value: (
                      <StatusBadge
                        status={
                          row.review.revision
                            ? "revision requested"
                            : "accepted"
                        }
                      />
                    ),
                  },
                  {
                    label: "Marks",
                    value:
                      row.review.marks !== null
                        ? `${row.review.marks} / ${row.assignment.maxMarks}`
                        : "No marks",
                  },
                  { label: "Feedback", value: row.review.feedback },
                  {
                    label: "Internal note",
                    value: row.review.privateNote || "None",
                  },
                ]}
              />
              {rubric}
            </SectionCard>
          ) : latest?.id === row.attempt.id ? (
            <AdmissionForm action={dailyStaff} label="Save review">
              <Meta
                intent="review"
                fields={{
                  batchId: row.assignment.batchId,
                  attemptId: row.attempt.id,
                }}
              />
              <h2 className="text-lg font-semibold">Evaluate submission</h2>
              {rubric}
              <div className="grid gap-3 sm:grid-cols-2">
                <Text
                  name="marks"
                  label={`Marks (out of ${row.assignment.maxMarks})`}
                  type="number"
                  value={row.review?.marks}
                />
                <Select
                  name="outcome"
                  label="Outcome"
                  options={options(["accepted", "revision"])}
                  value={row.review?.revision ? "revision" : "accepted"}
                  required
                />
              </div>
              <Text
                name="feedback"
                label="Feedback for intern"
                value={row.review?.feedback}
                area
                hint="Required before publishing."
              />
              <Text
                name="privateNote"
                label="Internal reviewer note"
                value={row.review?.privateNote}
                area
                rows={3}
                hint="Only staff see this."
              />
              <Text
                name="newDeadline"
                label="Revision deadline (UTC)"
                type="datetime-local"
                hint="Only used when you request a revision."
              />
              <div className="review-publish">
                <Checkbox
                  name="publish"
                  label="Publish to the intern now"
                  description="Leave unchecked to save a draft. Published reviews can't be edited."
                />
              </div>
            </AdmissionForm>
          ) : (
            <div className="status-panel grid gap-2">
              <p>A newer attempt exists. Review the latest attempt instead.</p>
              {latest && (
                <Link
                  href={link(latest.id)}
                  className="font-semibold text-primary"
                >
                  Open the latest attempt
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
