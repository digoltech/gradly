import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  assessmentAllocations,
  assessmentAttempts,
  assessmentResults,
  assessments,
  workFiles,
} from "@/db/schema";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { StatTile } from "@/components/stat-tile";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/dates";
import { AdmissionForm } from "@/modules/admissions/form";
import { AdmissionError, id } from "@/modules/admissions/rules";
import { loadInternPage, Meta, Panel, SafeMarkdown } from "@/modules/daily/ui";
import { PrivateUpload, TaskDownload } from "@/modules/daily/task-file";
import { assessmentAction } from "./actions";
import { AttemptForm } from "./attempt-form";
import { eligibleExam, examScope, internQuestions } from "./service";
import { BackLink } from "@/components/back-link";

export async function InternAssessments({
  selected,
  allocationId,
  attemptId,
  attemptPage = false,
}: {
  selected?: string;
  allocationId?: string;
  attemptId?: string;
  attemptPage?: boolean;
}) {
  const { actor, choice, picker } = await loadInternPage(
    selected,
    "/intern/assessments",
  );
  const db = getDb(),
    now = new Date();
  if (!allocationId) {
    const rows = await db
      .select({ id: assessmentAllocations.id, exam: assessments })
      .from(assessmentAllocations)
      .innerJoin(
        assessments,
        eq(assessments.id, assessmentAllocations.assessmentId),
      )
      .where(
        and(
          eq(assessmentAllocations.enrollmentId, choice.id),
          inArray(assessments.state, ["published", "archived"]),
        ),
      )
      .orderBy(asc(assessments.closesAt), asc(assessments.id))
      .limit(100);
    const status = (exam: typeof assessments.$inferSelect) =>
      exam.opensAt > now
        ? "upcoming"
        : exam.closesAt <= now
          ? "closed"
          : "open";
    return (
      <>
        <PageHeader title="Assessments" context={[choice.label]} />
        {picker}
        {rows.length ? (
          <ul className="task-grid">
            {rows.map(({ id, exam }) => (
              <li key={id}>
                <Link
                  href={`/intern/assessments/${id}?enrollment=${choice.id}`}
                  className="task-card"
                  data-overdue={false}
                  data-muted={status(exam) === "closed"}
                >
                  <span className="flex items-start justify-between gap-3">
                    <span className="font-semibold">{exam.title}</span>
                    <StatusBadge status={status(exam)} />
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {exam.duration} min · {exam.maxMarks} marks · Pass{" "}
                    {exam.passMark}
                  </span>
                  <span className="text-sm">
                    {status(exam) === "upcoming"
                      ? `Opens ${formatDate(exam.opensAt, choice.zone)}`
                      : status(exam) === "open"
                        ? `Closes ${formatDate(exam.closesAt, choice.zone)}`
                        : `Closed ${formatDate(exam.closesAt, choice.zone)}`}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            title="No assessments yet"
            description="Assessments allocated to this enrollment show up here."
          />
        )}
      </>
    );
  }
  if (
    !id.safeParse(allocationId).success ||
    (attemptId && !id.safeParse(attemptId).success)
  )
    notFound();
  const scope = await examScope(db, actor.id, allocationId).catch((error) => {
    if (error instanceof AdmissionError) notFound();
    throw error;
  });
  const exam = scope.assessment;
  const attempts = await db
    .select({
      id: assessmentAttempts.id,
      number: assessmentAttempts.number,
      deadline: assessmentAttempts.deadline,
      state: assessmentAttempts.state,
      total: assessmentResults.total,
      publishedAt: assessmentResults.publishedAt,
    })
    .from(assessmentAttempts)
    .leftJoin(
      assessmentResults,
      and(
        eq(assessmentResults.attemptId, assessmentAttempts.id),
        isNotNull(assessmentResults.publishedAt),
      ),
    )
    .where(eq(assessmentAttempts.allocationId, allocationId))
    .orderBy(desc(assessmentAttempts.number));
  const active = attempts.find(
    (item) => item.state === "in_progress" && item.deadline > now,
  );
  const base = "/intern/assessments/" + allocationId;
  const selectedQuery = "?enrollment=" + scope.enrollment.id;
  const attemptUrl = (value: string) =>
    base + "/attempt" + selectedQuery + "&attempt=" + value;
  if (attemptPage) {
    const chosen = attemptId
      ? attempts.find((item) => item.id === attemptId)
      : attempts[0];
    if (!chosen) notFound();
    const [[record], items, files] = await Promise.all([
      db
        .select({
          answers: assessmentAttempts.answers,
          answerVersion: assessmentAttempts.answerVersion,
          total: assessmentResults.total,
          feedback: assessmentResults.feedback,
          manual: assessmentResults.manual,
        })
        .from(assessmentAttempts)
        .leftJoin(
          assessmentResults,
          and(
            eq(assessmentResults.attemptId, assessmentAttempts.id),
            isNotNull(assessmentResults.publishedAt),
          ),
        )
        .where(
          and(
            eq(assessmentAttempts.id, chosen.id),
            eq(assessmentAttempts.allocationId, allocationId),
          ),
        ),
      internQuestions(db, exam.id),
      active?.id === chosen.id
        ? db
            .select({ id: workFiles.id, name: workFiles.fileName })
            .from(workFiles)
            .where(
              and(
                eq(workFiles.attemptId, chosen.id),
                eq(workFiles.status, "clean"),
              ),
            )
            .orderBy(desc(workFiles.createdAt))
            .limit(50)
        : Promise.resolve([]),
    ]);
    const canAnswer =
      chosen.state === "in_progress" && eligibleExam(scope, now);
    return (
      <>
        <PageHeader
          title={exam.title}
          description={
            "Attempt " +
            chosen.number +
            " · Deadline " +
            formatDate(chosen.deadline, scope.batch.timeZone)
          }
        />
        <BackLink href={base + selectedQuery}>Back to assessment</BackLink>
        {chosen.state === "in_progress" ? (
          <>
            {canAnswer &&
              chosen.deadline > now &&
              items.some(
                (item) => item.kind === "coding" || item.kind === "practical",
              ) && <PrivateUpload scope={{ attemptId: chosen.id }} />}
            {canAnswer || chosen.deadline <= now ? (
              <AttemptForm
                key={chosen.id}
                attemptId={chosen.id}
                initialVersion={record.answerVersion}
                initialAnswers={record.answers}
                questions={items}
                files={files}
                remainingSeconds={Math.max(
                  0,
                  Math.ceil((chosen.deadline.getTime() - now.getTime()) / 1000),
                )}
              />
            ) : (
              <p>This assessment is unavailable for the current enrollment.</p>
            )}
          </>
        ) : (
          <>
            <Panel>
              <h2 className="font-semibold">
                {chosen.state === "expired" ? "Time expired" : "Submitted"}
              </h2>
              {record.total === null ? (
                <p>Results are awaiting publication.</p>
              ) : (
                <>
                  <p className="font-semibold">
                    {record.total}/{exam.maxMarks} ·{" "}
                    {record.total >= exam.passMark
                      ? "Passed"
                      : "Below pass mark"}
                  </p>
                  {record.feedback && (
                    <p className="whitespace-pre-wrap">{record.feedback}</p>
                  )}
                </>
              )}
            </Panel>
            {items.map((item, index) => {
              const answer = record.answers[item.id],
                grade = record.manual?.find(
                  (mark) => mark.questionId === item.id,
                );
              return (
                <Panel key={item.id}>
                  <h2 className="font-semibold">Question {index + 1}</h2>
                  <p className="whitespace-pre-wrap">{item.prompt}</p>
                  <p className="whitespace-pre-wrap break-words">
                    {answer?.value
                      ? item.kind === "mcq"
                        ? item.choices[Number(answer.value)]
                        : answer.value
                      : "No written answer"}
                  </p>
                  {answer?.fileId && (
                    <TaskDownload workFileId={answer.fileId} />
                  )}
                  {grade && (
                    <p>
                      {grade.marks}/{item.maxMarks} · {grade.feedback}
                    </p>
                  )}
                </Panel>
              );
            })}
          </>
        )}
      </>
    );
  }
  const eligible = eligibleExam(scope, now);
  return (
    <>
      <PageHeader
        title={exam.title}
        breadcrumbs={[
          { label: "Assessments", href: "/intern/assessments" + selectedQuery },
          { label: exam.title },
        ]}
        context={[choice.label]}
      />
      <section
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
        aria-label="Assessment facts"
      >
        <StatTile label="Duration" value={`${exam.duration} min`} />
        <StatTile label="Maximum marks" value={exam.maxMarks} />
        <StatTile label="Pass mark" value={exam.passMark} />
        <StatTile
          label="Attempts used"
          value={`${attempts.length}/${exam.attemptLimit}`}
        />
      </section>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
        <SectionCard
          title="Instructions"
          description={`${formatDate(exam.opensAt, scope.batch.timeZone)} to ${formatDate(exam.closesAt, scope.batch.timeZone)} · ${scope.batch.timeZone}`}
        >
          <SafeMarkdown body={exam.instructions} />
        </SectionCard>
        <div className="grid gap-4">
          {eligible && active && (
            <SignatureCard
              tone="orange"
              eyebrow="In progress"
              title="Your attempt is running"
              meta={`Deadline ${formatDate(active.deadline, scope.batch.timeZone)}`}
              action={{ href: attemptUrl(active.id), label: "Resume attempt" }}
            />
          )}
          {eligible && !active && attempts.length < exam.attemptLimit && (
            <section
              className="signature-card"
              data-tone="blue"
              aria-labelledby="start-attempt"
            >
              <h2 id="start-attempt" className="text-eyebrow">
                Ready when you are
              </h2>
              <p className="signature-title">
                The timer starts as soon as you begin
              </p>
              <p className="signature-meta">
                {exam.duration} minutes · answers save as you go
              </p>
              <AdmissionForm
                action={assessmentAction}
                label="Start timed attempt"
                bare
                variant="lime"
              >
                <Meta intent="start" fields={{ allocation: allocationId }} />
              </AdmissionForm>
            </section>
          )}
          {!eligible && !attempts.length && (
            <p className="status-panel">
              {exam.opensAt > now
                ? `Opens ${formatDate(exam.opensAt, scope.batch.timeZone)}.`
                : "This assessment is closed."}
            </p>
          )}
          {attempts.length > 0 && (
            <SectionCard title="Attempts" headingLevel={2}>
              <ul className="priority-list">
                {attempts.map((item) => (
                  <li key={item.id}>
                    <Link href={attemptUrl(item.id)} className="priority-item">
                      <span className="font-semibold">
                        Attempt {item.number}
                      </span>
                      {item.total !== null ? (
                        <span className="font-semibold tabular-nums">
                          {item.total}/{exam.maxMarks}
                        </span>
                      ) : (
                        <StatusBadge
                          status={
                            item.state === "in_progress" && item.deadline > now
                              ? "in progress"
                              : "pending review"
                          }
                        />
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}
        </div>
      </div>
    </>
  );
}
