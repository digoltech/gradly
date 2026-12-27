import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { getDb } from "@/db";
import {
  assessmentAllocations,
  assessmentAttempts,
  assessmentBlueprint,
  assessmentResults,
  assessments,
  batches,
  enrollments,
  internProfiles,
  questions,
  questionType,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { inputClass } from "@/components/ui/field";
import { formatDate } from "@/lib/dates";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import { id } from "@/modules/admissions/rules";
import { assignedBatchIds } from "@/modules/daily/learning";
import { Meta, Panel, SafeMarkdown } from "@/modules/daily/ui";
import { TaskDownload } from "@/modules/daily/task-file";
import { projectRoster } from "@/modules/projects/service";
import { assessmentAction } from "./actions";
import { Checkbox } from "@/components/ui/checkbox";
import { SearchableCheckboxGroup } from "@/components/ui/checkbox-search";
import { FormSection } from "@/components/form-section";
import { BackLink } from "@/components/back-link";

type Role = "admin" | "mentor";
const utc = (date: Date | undefined) => date?.toISOString().slice(0, 16);

export async function StaffAssessments({
  role,
  batchId,
  questionId,
  assessmentId,
  reviewId,
  area = "index",
}: {
  role: Role;
  batchId?: string;
  questionId?: string;
  assessmentId?: string;
  reviewId?: string;
  area?: "index" | "questions" | "new" | "detail" | "review";
}) {
  const actor = await requireWorkspace(role),
    db = getDb();
  const choicesPromise = assignedBatchIds(db, actor.id, role === "admin");
  if (
    (assessmentId && !id.safeParse(assessmentId).success) ||
    (reviewId && !id.safeParse(reviewId).success)
  )
    notFound();
  const [choices, [existing]] = await Promise.all([
    choicesPromise,
    assessmentId
      ? db.select().from(assessments).where(eq(assessments.id, assessmentId))
      : [],
  ]);
  if (assessmentId && !existing) notFound();
  const selected = existing?.batchId ?? batchId;
  const choice = selected ? choices.find((x) => x.id === selected) : choices[0];
  if (selected && !choice) notFound();
  if (!choice)
    return (
      <PageHeader
        title="Assessments"
        description="Assign a batch before managing assessments."
      />
    );
  const root = "/" + role + "/assessments",
    query = "?batch=" + choice.id;
  const picker = (
    <form method="get" className="table-scope-filters">
      <Select
        name="batch"
        label="Batch"
        value={choice.id}
        options={choices.map((x) => ({ value: x.id, label: x.label }))}
      />
      <Button variant="secondary" type="submit">
        Apply filters
      </Button>
    </form>
  );
  const tools = (
    <nav className="tool-links" aria-label="Assessment tools">
      <Link
        aria-current={area === "index" ? "page" : undefined}
        href={root + query}
      >
        Assessments
      </Link>
      <Link
        aria-current={area === "questions" ? "page" : undefined}
        href={root + "/questions" + query}
      >
        Question bank
      </Link>
      <Link
        aria-current={area === "new" ? "page" : undefined}
        href={root + "/new" + query}
      >
        Create assessment
      </Link>
    </nav>
  );
  if (area === "questions") {
    const bank = await db
      .select()
      .from(questions)
      .where(eq(questions.batchId, choice.id))
      .orderBy(desc(questions.createdAt), desc(questions.id))
      .limit(150);
    const item = questionId ? bank.find((x) => x.id === questionId) : undefined;
    if (questionId && !item) notFound();
    return (
      <>
        <PageHeader title="Question bank" description={choice.label} />
        {tools}
        <DataTable
          key={choice.id}
          title="Question versions"
          scopeFilters={picker}
          context={choice.label}
          filterKeys={["kind"]}
          columns={[
            { key: "prompt", label: "Prompt" },
            { key: "kind", label: "Question type" },
            { key: "version", label: "Version" },
            { key: "marks", label: "Maximum marks" },
          ]}
          rows={bank.map((entry) => ({
            id: entry.id,
            href: `${root}/questions${query}&question=${entry.id}`,
            cells: {
              prompt: entry.prompt,
              kind: entry.kind,
              version: entry.version,
              marks: entry.maxMarks,
            },
          }))}
          empty="No questions in this batch."
        />
        {item && (
          <div>
            <Button asChild variant="outline">
              <Link href={root + "/questions" + query}>
                Add a different question
              </Link>
            </Button>
          </div>
        )}
        <AdmissionForm
          action={assessmentAction}
          label={item ? "Save a new question version" : "Add question"}
        >
          <Meta
            intent="question"
            fields={{ batchId: choice.id, questionId: item?.id ?? "" }}
          />
          <Select
            name="kind"
            label="Question type"
            value={item?.kind ?? "mcq"}
            options={options(questionType.enumValues)}
            required
          />
          <Text
            name="prompt"
            label="Prompt"
            value={item?.prompt}
            area
            required
          />
          <Text
            name="maxMarks"
            label="Max marks"
            type="number"
            value={item?.maxMarks ?? 1}
            required
          />
          <Text
            name="choices"
            label="MCQ choices (one per line)"
            value={item?.choices.join("\n")}
            area
          />
          <Text
            name="correctChoice"
            label="Correct choice number for MCQ"
            type="number"
            value={
              item?.correctChoice == null ? undefined : item.correctChoice + 1
            }
          />
          <Text
            name="rubric"
            label="Grading rubric for manual questions"
            value={item?.rubric}
            area
          />
        </AdmissionForm>
      </>
    );
  }

  if (area === "new" || (area === "detail" && existing?.state === "draft")) {
    const [bank, roster, selectedQuestions] = await Promise.all([
      db
        .select()
        .from(questions)
        .where(eq(questions.batchId, choice.id))
        .orderBy(desc(questions.createdAt), desc(questions.id))
        .limit(150),
      projectRoster(db, choice.id),
      existing
        ? db
            .select()
            .from(assessmentBlueprint)
            .where(eq(assessmentBlueprint.assessmentId, existing.id))
        : Promise.resolve([]),
    ]);
    return (
      <>
        <PageHeader
          title={existing?.title ?? "Create assessment"}
          description={choice.label}
        />
        {tools}
        {!existing && (
          <div className="surface p-4">
            <div className="table-filter-row">{picker}</div>
          </div>
        )}
        {!bank.length ? (
          <p className="status-panel">
            Add at least one question to this batch’s question bank first.
          </p>
        ) : (
          <AdmissionForm
            action={assessmentAction}
            label="Save assessment"
            sticky
            note="Saved as a draft until you publish."
          >
            <Meta
              intent="configure"
              fields={{ batchId: choice.id, assessmentId: existing?.id ?? "" }}
            />
            <FormSection
              title="Details"
              description="Interns read these before they start."
              columns={1}
            >
              <Text
                name="title"
                label="Assessment title"
                value={existing?.title}
                required
              />
              <Text
                name="instructions"
                label="Instructions"
                value={existing?.instructions}
                area
                required
              />
            </FormSection>
            <FormSection
              title="Window and rules"
              description="Times are in UTC."
            >
              <Text
                name="opensAt"
                label="Opens at (UTC)"
                type="datetime-local"
                value={utc(existing?.opensAt)}
                required
              />
              <Text
                name="closesAt"
                label="Closes at (UTC)"
                type="datetime-local"
                value={utc(existing?.closesAt)}
                required
              />
              <Text
                name="duration"
                label="Duration in minutes"
                type="number"
                value={existing?.duration ?? 30}
                required
              />
              <Text
                name="attemptLimit"
                label="Attempt limit"
                type="number"
                value={existing?.attemptLimit ?? 1}
                required
              />
              <Text
                name="passMark"
                label="Pass mark"
                type="number"
                value={existing?.passMark ?? 1}
                required
              />
            </FormSection>
            <FormSection
              title="Questions"
              description="Tick the questions to include and set their order."
              columns={1}
            >
              {bank.map((item, index) => {
                const position = selectedQuestions.find(
                  (x) => x.questionId === item.id,
                )?.position;
                return (
                  <div
                    className="grid gap-2 rounded-[var(--radius-control)] border border-border p-3 sm:grid-cols-[minmax(0,1fr)_6rem] sm:items-center"
                    key={item.id}
                  >
                    <Checkbox
                      name="question"
                      value={item.id}
                      defaultChecked={position !== undefined}
                      label={
                        <>
                          {item.prompt} · v{item.version} · {item.maxMarks}{" "}
                          marks
                        </>
                      }
                    />
                    <Text
                      name={"position-" + item.id}
                      label="Order"
                      type="number"
                      value={position ?? index + 1}
                    />
                  </div>
                );
              })}
            </FormSection>
            {roster.length > 0 && (
              <FormSection
                title="Allocation"
                description={`${roster.length} eligible ${roster.length === 1 ? "intern" : "interns"} in ${choice.label}.`}
                columns={1}
              >
                <SearchableCheckboxGroup
                  legend="Eligible interns"
                  hint="Leave all unchecked to allocate to every eligible intern when you publish."
                  name="member"
                  items={roster.map((member) => ({
                    value: member.id,
                    label: member.name,
                  }))}
                />
              </FormSection>
            )}
            <FormSection title="Publish" columns={1}>
              <Checkbox
                name="publish"
                label="Publish and allocate"
                description="Interns see the assessment once it opens. Published assessments can't be edited."
              />
            </FormSection>
          </AdmissionForm>
        )}
      </>
    );
  }

  if (area === "review") {
    const [row] = await db
      .select({
        attempt: assessmentAttempts,
        result: assessmentResults,
        name: internProfiles.name,
        exam: assessments,
        zone: batches.timeZone,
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
      .innerJoin(batches, eq(batches.id, assessments.batchId))
      .innerJoin(
        enrollments,
        eq(enrollments.id, assessmentAllocations.enrollmentId),
      )
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .leftJoin(
        assessmentResults,
        eq(assessmentResults.attemptId, assessmentAttempts.id),
      )
      .where(
        and(
          eq(assessmentAttempts.id, reviewId!),
          eq(assessments.id, existing!.id),
          ne(assessmentAttempts.state, "in_progress"),
          role === "mentor" ? eq(batches.mentorId, actor.id) : undefined,
        ),
      );
    if (!row) notFound();
    const items = await db
      .select({ item: questions })
      .from(assessmentBlueprint)
      .innerJoin(questions, eq(questions.id, assessmentBlueprint.questionId))
      .where(eq(assessmentBlueprint.assessmentId, row.exam.id))
      .orderBy(asc(assessmentBlueprint.position));
    const review = (
      <>
        {items.map(({ item }, index) => {
          const answer = row.attempt.answers[item.id],
            mark = row.result?.manual.find((x) => x.questionId === item.id);
          const answerText =
            item.kind === "mcq"
              ? answer?.value
                ? (item.choices[Number(answer.value)] ?? "No answer")
                : "No answer"
              : answer?.value || "No written answer";
          return (
            <div
              key={item.id}
              className="grid gap-2 rounded-lg border border-border p-4"
            >
              <h2 className="font-semibold">
                Question {index + 1} · {item.maxMarks} marks
              </h2>
              <p className="whitespace-pre-wrap">{item.prompt}</p>
              <p className="whitespace-pre-wrap break-words">{answerText}</p>
              {answer?.fileId && <TaskDownload workFileId={answer.fileId} />}
              {item.kind === "mcq" ? (
                <p>Correct choice · {item.choices[item.correctChoice ?? -1]}</p>
              ) : (
                <>
                  <p className="whitespace-pre-wrap">Rubric · {item.rubric}</p>
                  {row.result?.publishedAt ? (
                    <p>
                      {mark?.marks}/{item.maxMarks} · {mark?.feedback}
                    </p>
                  ) : (
                    <>
                      <input type="hidden" name="manual" value={item.id} />
                      <label className="grid gap-2 text-sm font-medium">
                        Marks for question {index + 1}
                        <input
                          className={inputClass}
                          type="number"
                          name={"mark-" + item.id}
                          min={0}
                          max={item.maxMarks}
                          defaultValue={mark?.marks}
                        />
                      </label>
                      <Text
                        name={"feedback-" + item.id}
                        label={"Feedback for question " + (index + 1)}
                        value={mark?.feedback}
                        area
                      />
                    </>
                  )}
                </>
              )}
            </div>
          );
        })}
      </>
    );
    return (
      <>
        <PageHeader
          title="Grade assessment"
          description={
            row.name +
            " · " +
            row.exam.title +
            " · Attempt " +
            row.attempt.number
          }
        />
        <BackLink href={root + "/" + row.exam.id}>Back to assessment</BackLink>
        <p>
          Objective marks {row.attempt.objectiveMarks} ·{" "}
          {row.attempt.endedAt ? formatDate(row.attempt.endedAt, row.zone) : ""}
        </p>
        {row.result?.publishedAt ? (
          <Panel>
            <p>
              Published result · {row.result.total}/{row.exam.maxMarks}
            </p>
            <p>{row.result.feedback}</p>
            {review}
          </Panel>
        ) : (
          <AdmissionForm
            action={assessmentAction}
            label="Save assessment result"
          >
            <Meta
              intent="grade"
              fields={{ batchId: row.exam.batchId, attemptId: row.attempt.id }}
            />
            {review}
            <Text
              name="feedback"
              label="Overall feedback"
              value={row.result?.feedback}
              area
            />
            <Checkbox name="publish" label="Publish result to the intern" />
          </AdmissionForm>
        )}
      </>
    );
  }

  if (area === "detail" && existing) {
    const attempts = await db
      .select({
        id: assessmentAttempts.id,
        number: assessmentAttempts.number,
        name: internProfiles.name,
        state: assessmentAttempts.state,
        total: assessmentResults.total,
        published: assessmentResults.publishedAt,
      })
      .from(assessmentAttempts)
      .innerJoin(
        assessmentAllocations,
        eq(assessmentAllocations.id, assessmentAttempts.allocationId),
      )
      .innerJoin(
        enrollments,
        eq(enrollments.id, assessmentAllocations.enrollmentId),
      )
      .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
      .leftJoin(
        assessmentResults,
        eq(assessmentResults.attemptId, assessmentAttempts.id),
      )
      .where(eq(assessmentAllocations.assessmentId, existing.id))
      .orderBy(desc(assessmentAttempts.createdAt), desc(assessmentAttempts.id))
      .limit(150);
    return (
      <>
        <PageHeader title={existing.title} description={choice.label} />
        {tools}
        <Panel>
          <SafeMarkdown body={existing.instructions} />
          <p>
            {existing.duration} minutes · {existing.attemptLimit} attempts ·{" "}
            {existing.maxMarks} marks
          </p>
        </Panel>
        <DataTable
          key={existing.id}
          title="Assessment attempts"
          context={existing.title}
          filterKeys={["state", "publication"]}
          columns={[
            { key: "name", label: "Intern" },
            { key: "attempt", label: "Attempt" },
            { key: "state", label: "Status", status: true },
            { key: "marks", label: "Marks" },
            { key: "publication", label: "Result" },
          ]}
          rows={attempts.map((item) => ({
            id: item.id,
            href:
              item.state !== "in_progress"
                ? `${root}/${existing.id}/review/${item.id}`
                : undefined,
            cells: {
              name: item.name,
              attempt: item.number,
              state: item.state.replaceAll("_", " "),
              marks: item.total,
              publication:
                item.total !== null
                  ? item.published
                    ? "Published"
                    : "Draft marks"
                  : null,
            },
          }))}
          empty="No attempts yet."
        />
      </>
    );
  }

  const list = await db
    .select()
    .from(assessments)
    .where(and(inArray(assessments.batchId, [choice.id])))
    .orderBy(desc(assessments.opensAt), desc(assessments.id))
    .limit(100);
  return (
    <>
      <PageHeader title="Assessments" description={choice.label} />
      {tools}
      <DataTable
        key={choice.id}
        title="Batch assessments"
        scopeFilters={picker}
        context={choice.label}
        filterKeys={["status"]}
        columns={[
          { key: "title", label: "Assessment" },
          { key: "status", label: "Status", status: true },
          { key: "duration", label: "Minutes" },
          { key: "marks", label: "Maximum marks" },
        ]}
        rows={list.map((exam) => ({
          id: exam.id,
          href: `${root}/${exam.id}`,
          cells: {
            title: exam.title,
            status: exam.state,
            duration: exam.duration,
            marks: exam.maxMarks,
          },
        }))}
        empty="No assessments in this batch."
      />
    </>
  );
}
