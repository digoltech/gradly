import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  admissionDocuments,
  alumniProfiles,
  collegeDocuments,
  batches,
  closureDecision,
  completionDecisions,
  courses,
  documentKind,
  documentTemplates,
  enrollments,
  hiringHistory,
  hiringKind,
  internProfiles,
  internReflections,
  issuedDocuments,
  recommendationKind,
  recommendations,
  scorecards,
  scoreCategories,
  user,
  weeklyFeedback,
  type ScoreComponent,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui/button";
import { BackLink } from "@/components/back-link";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { StatTile } from "@/components/stat-tile";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { ProgressBar } from "@/components/progress-bar";
import { SectionCard } from "@/components/section-card";
import { SignatureCard } from "@/components/signature-card";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/dates";
import { requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm, ResumeDownload } from "@/modules/admissions/form";
import { Select, Text, options } from "@/modules/admissions/fields";
import {
  AdmissionError,
  id,
  unresolvedStates,
} from "@/modules/admissions/rules";
import { assignedBatchIds } from "@/modules/daily/learning";
import { localClock } from "@/modules/daily/attendance";
import { PrivateUpload, TaskDownload } from "@/modules/daily/task-file";
import { loadInternPage, Meta, Panel } from "@/modules/daily/ui";
import { closureAction } from "./actions";
import {
  activeDocumentKinds,
  allowedGrades,
  defaultTitles,
  documentFields,
  isLegacySeedTemplate,
  previewAlumniDocument,
  previewDocument,
} from "./documents";
import {
  enrollmentRecord,
  latestRubric,
  ongoing,
  performanceEvidence,
} from "./performance";
import { latestRecommendation } from "./service";
import { TemplateBody } from "./template-body";
import { Checkbox } from "@/components/ui/checkbox";

const pretty = (value: string) => value.replaceAll("_", " ");
const empty = { label: "All", value: "" };
const links = "font-semibold text-primary hover:underline";

function Score({
  components,
  overall,
}: {
  components: ScoreComponent[];
  overall: number | null;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
      <SignatureCard
        tone="blue"
        eyebrow="Overall score"
        headingLevel={3}
        value={overall === null ? "—" : (overall / 100).toFixed(2) + "%"}
        meta={
          overall === null
            ? "Provisional · some evidence isn't finalized yet"
            : "Weighted across all categories"
        }
      />
      <SectionCard title="By category" headingLevel={3}>
        <ul className="bar-list">
          {components.map((item) => (
            <li key={item.category}>
              <span className="flex justify-between gap-3 text-sm font-semibold">
                <span className="capitalize">
                  {item.category}{" "}
                  <span className="font-normal text-muted-foreground">
                    · weight {item.weight}%
                  </span>
                </span>
                <span className="tabular-nums">
                  {item.percent === null ? "Pending" : item.percent + "%"}
                </span>
              </span>
              <ProgressBar
                value={item.percent ?? 0}
                max={100}
                label={`${item.category} score`}
                className="progress-track mt-2"
              />
              <span className="mt-1 block text-xs text-muted-foreground">
                {item.finalized} of {item.expected} finalized
              </span>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}
export function DocumentList({
  docs,
  admin = false,
}: {
  docs: {
    id: string;
    kind: (typeof documentKind.enumValues)[number];
    number: string;
    revokedAt: Date | null;
    createdAt: Date;
  }[];
  admin?: boolean;
}) {
  if (!docs.length)
    return (
      <EmptyState
        title="No documents issued yet"
        description="Offer letters, certificates and other documents appear here once they're issued."
      />
    );
  return (
    <div className="task-grid">
      {docs.map((doc) => (
        <section key={doc.id} className="section-card">
          <div className="flex items-start justify-between gap-3">
            <h2 className="font-semibold">{defaultTitles[doc.kind]}</h2>
            <StatusBadge status={doc.revokedAt ? "revoked" : "issued"} />
          </div>
          <p className="text-sm text-muted-foreground">
            {doc.number} · {formatDate(doc.createdAt, "Asia/Kolkata")}
          </p>
          {!doc.revokedAt && (
            <div>
              <Button asChild variant="outline">
                <a href={"/api/documents/" + doc.id}>Download PDF</a>
              </Button>
            </div>
          )}
          {admin && !doc.revokedAt && (
            <AdmissionForm
              action={closureAction}
              id={"revoke-form-" + doc.id}
              label="Revoke document"
              bare
              hideSubmit
            >
              <Meta intent="revoke" fields={{ document: doc.id }} />
              <Text
                label="Reason for revocation"
                name="reason"
                fieldId={"revoke-" + doc.id}
                required
              />
              <div>
                <ConfirmDialog
                  trigger="Revoke document"
                  triggerVariant="outline"
                  confirmVariant="danger"
                  formId={"revoke-form-" + doc.id}
                  title="Revoke this document?"
                  confirmLabel="Revoke document"
                  description={
                    <>
                      The download link for <strong>{doc.number}</strong> stops
                      working for the intern straight away. You can issue a
                      replacement afterwards.
                    </>
                  }
                />
              </div>
            </AdmissionForm>
          )}
        </section>
      ))}
    </div>
  );
}

export async function InternClosure({
  area,
  selected,
}: {
  area: "performance" | "completion" | "documents";
  selected?: string;
}) {
  const { choice, picker } = await loadInternPage(selected, "/intern/" + area);
  const db = getDb();
  const title = {
    performance: "Performance",
    completion: "Completion",
    documents: "Documents",
  }[area];
  const navigation = (
    <nav className="tool-links" aria-label="Internship records">
      {["performance", "completion", "documents"].map((value) => (
        <Link
          key={value}
          className="capitalize"
          aria-current={value === area ? "page" : undefined}
          href={"/intern/" + value + "?enrollment=" + choice.id}
        >
          {value}
        </Link>
      ))}
    </nav>
  );
  let content;
  if (area === "performance") {
    const [cards, feedback] = await Promise.all([
      db
        .select({
          id: scorecards.id,
          components: scorecards.components,
          overallBps: scorecards.overallBps,
          version: scorecards.version,
          createdAt: scorecards.createdAt,
        })
        .from(scorecards)
        .where(eq(scorecards.enrollmentId, choice.id))
        .orderBy(desc(scorecards.version)),
      db
        .select({
          id: weeklyFeedback.id,
          weekOf: weeklyFeedback.weekOf,
          conduct: weeklyFeedback.conduct,
          strengths: weeklyFeedback.strengths,
          improvements: weeklyFeedback.improvements,
          actions: weeklyFeedback.actions,
        })
        .from(weeklyFeedback)
        .where(eq(weeklyFeedback.enrollmentId, choice.id))
        .orderBy(desc(weeklyFeedback.weekOf), desc(weeklyFeedback.createdAt)),
    ]);
    content = (
      <>
        {cards.length ? (
          cards.map((card) => (
            <section className="grid gap-3" key={card.id}>
              <h2 className="font-semibold">
                Scorecard version {card.version} ·{" "}
                {formatDate(card.createdAt, choice.zone)}
              </h2>
              <Score components={card.components} overall={card.overallBps} />
            </section>
          ))
        ) : (
          <p>Your mentor has yet to publish a scorecard.</p>
        )}
        <h2 className="text-lg font-semibold">Weekly feedback</h2>
        {feedback.length ? (
          feedback.map((item) => (
            <Panel key={item.id}>
              <h3 className="font-medium">
                {item.weekOf}
                {item.conduct !== null
                  ? " · Conduct " + item.conduct + "%"
                  : ""}
              </h3>
              <p className="whitespace-pre-wrap">
                Strengths · {item.strengths}
              </p>
              <p className="whitespace-pre-wrap">
                Areas to improve · {item.improvements}
              </p>
              <p className="whitespace-pre-wrap">
                Next actions · {item.actions}
              </p>
            </Panel>
          ))
        ) : (
          <p>No feedback has been recorded.</p>
        )}
      </>
    );
  } else if (area === "documents") {
    const record = await enrollmentRecord(db, choice.id);
    const [docs, resumes, education] = await Promise.all([
      db
        .select({
          id: issuedDocuments.id,
          kind: issuedDocuments.kind,
          number: issuedDocuments.number,
          createdAt: issuedDocuments.createdAt,
          revokedAt: issuedDocuments.revokedAt,
        })
        .from(issuedDocuments)
        .where(
          and(
            eq(issuedDocuments.enrollmentId, choice.id),
            inArray(issuedDocuments.kind, [...activeDocumentKinds]),
            isNull(issuedDocuments.revokedAt),
          ),
        )
        .orderBy(desc(issuedDocuments.createdAt)),
      db
        .select({
          id: admissionDocuments.id,
          name: admissionDocuments.fileName,
        })
        .from(admissionDocuments)
        .where(
          and(
            eq(
              admissionDocuments.applicationId,
              record.enrollment.applicationId,
            ),
            eq(admissionDocuments.status, "clean"),
          ),
        )
        .orderBy(desc(admissionDocuments.createdAt)),
      db
        .select({ id: collegeDocuments.id, name: collegeDocuments.fileName })
        .from(collegeDocuments)
        .where(
          and(
            eq(collegeDocuments.enrollmentId, choice.id),
            eq(collegeDocuments.status, "clean"),
          ),
        )
        .orderBy(desc(collegeDocuments.createdAt)),
    ]);
    content = (
      <>
        <DocumentList docs={docs} />
        {resumes.length > 0 && (
          <Panel>
            <h2 className="font-semibold">Admission documents</h2>
            {resumes.map((file) => (
              <div className="grid gap-2" key={file.id}>
                <p>{file.name}</p>
                <ResumeDownload id={file.id} />
              </div>
            ))}
          </Panel>
        )}
        <Panel>
          <h2 className="font-semibold">College documents</h2>
          {education.map((item) => (
            <TaskDownload
              key={item.id}
              collegeFileId={item.id}
              label={"Download " + item.name}
            />
          ))}
          {ongoing(choice.state) && (
            <PrivateUpload scope={{ collegeEnrollmentId: choice.id }} />
          )}
        </Panel>
      </>
    );
  } else {
    const [[reflection], decisions, evidence] = await Promise.all([
      db
        .select()
        .from(internReflections)
        .where(eq(internReflections.enrollmentId, choice.id)),
      db
        .select({
          id: completionDecisions.id,
          kind: completionDecisions.kind,
          reason: completionDecisions.reason,
          endsOn: completionDecisions.recordedEndsOn,
        })
        .from(completionDecisions)
        .where(eq(completionDecisions.enrollmentId, choice.id))
        .orderBy(desc(completionDecisions.createdAt)),
      ongoing(choice.state)
        ? enrollmentRecord(db, choice.id).then((record) =>
            performanceEvidence(db, record),
          )
        : undefined,
    ]);
    content = (
      <>
        <div className="grid gap-4 lg:grid-cols-2">
          <SignatureCard
            tone={choice.state === "completed" ? "lime" : "carbon"}
            eyebrow={pretty(choice.state)}
            headingLevel={2}
            title={
              choice.state === "completed"
                ? "Internship complete"
                : `Scheduled to end ${choice.end}`
            }
            meta={
              evidence
                ? `${evidence.requiredLessons.completed} of ${evidence.requiredLessons.total} required lessons complete`
                : undefined
            }
            progress={
              evidence
                ? {
                    value: evidence.requiredLessons.completed,
                    max: evidence.requiredLessons.total,
                    label: "Required lessons complete",
                  }
                : undefined
            }
            action={
              choice.state === "completed"
                ? {
                    href: "/intern/documents?enrollment=" + choice.id,
                    label: "View issued documents",
                  }
                : undefined
            }
          />
          {evidence && (
            <SectionCard title="Before you can complete" headingLevel={2}>
              {evidence.blockers.length ? (
                <ul className="grid gap-2">
                  {evidence.blockers.map((item) => (
                    <li key={item} className="flex gap-2 text-sm">
                      <StatusBadge status="pending" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Nothing is blocking completion.
                </p>
              )}
            </SectionCard>
          )}
          {choice.state === "completed" && (
            <SectionCard title="What's next" headingLevel={2}>
              <Link className={links} href="/programs">
                Browse programs to re-enroll
              </Link>
            </SectionCard>
          )}
        </div>
        {decisions.map((decision) => (
          <Panel key={decision.id}>
            <h2 className="font-semibold capitalize">
              {pretty(decision.kind)}
            </h2>
            <p className="whitespace-pre-wrap">{decision.reason}</p>
            <p>End date · {decision.endsOn}</p>
          </Panel>
        ))}
        {reflection ? (
          <Panel>
            <h2 className="font-semibold">Your final feedback</h2>
            <p className="whitespace-pre-wrap">{reflection.body}</p>
          </Panel>
        ) : (
          ongoing(choice.state) && (
            <AdmissionForm action={closureAction} label="Submit final feedback">
              <Meta intent="reflection" fields={{ enrollment: choice.id }} />
              <Text
                name="body"
                label="What worked well and what should improve?"
                area
                required
              />
            </AdmissionForm>
          )
        )}
      </>
    );
  }
  return (
    <>
      <PageHeader title={title} description={choice.label} />
      {picker}
      {navigation}
      {content}
    </>
  );
}

type Role = "admin" | "mentor";
type StaffArea =
  "performance" | "completion" | "alumni" | "documents" | "certificates";
export async function ClosureIndex({
  role,
  area,
  batchId,
  courseId,
}: {
  role: Role;
  area: StaffArea;
  batchId?: string;
  courseId?: string;
}) {
  const actor = await requireWorkspace(role),
    db = getDb();
  const [choices, courseList] = await Promise.all([
    assignedBatchIds(db, actor.id, role === "admin"),
    area === "performance" && role === "admin"
      ? db
          .select({ id: courses.id, title: courses.title })
          .from(courses)
          .orderBy(asc(courses.title))
          .limit(300)
      : [],
  ]);
  if (batchId && !choices.some((x) => x.id === batchId)) notFound();
  const course = courseId
    ? courseList.find((x) => x.id === courseId)
    : undefined;
  const rubricPromise = course ? latestRubric(db, course.id) : undefined;
  const title = {
    performance: "Performance",
    completion: "Completion queue",
    alumni: "Students and hiring",
    documents: "Document issuance",
    certificates: "Certificates",
  }[area];
  const displayBatches = choices.filter(
    (choice) => !batchId || choice.id === batchId,
  );
  const rosterPromise = displayBatches.length
    ? db
        .select({
          id: enrollments.id,
          name: internProfiles.name,
          batch: batches.label,
          state: enrollments.state,
        })
        .from(enrollments)
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .innerJoin(batches, eq(batches.id, enrollments.batchId))
        .where(
          and(
            inArray(
              enrollments.batchId,
              displayBatches.map((x) => x.id),
            ),
            area === "alumni" || area === "certificates"
              ? eq(enrollments.state, "completed")
              : undefined,
            area === "completion"
              ? inArray(enrollments.state, unresolvedStates)
              : undefined,
          ),
        )
        .orderBy(asc(internProfiles.name), asc(enrollments.id))
        .limit(150)
    : [];
  const selfAlumniPromise =
    role === "admin" && area === "alumni"
      ? db
          .select({
            id: alumniProfiles.id,
            name: alumniProfiles.name,
            email: user.email,
            phone: alumniProfiles.phone,
            program: alumniProfiles.program,
            batch: alumniProfiles.batch,
            year: alumniProfiles.internshipYear,
            college: alumniProfiles.college,
            degree: alumniProfiles.degree,
          })
          .from(alumniProfiles)
          .innerJoin(user, eq(user.id, alumniProfiles.userId))
          .where(isNotNull(alumniProfiles.completedAt))
          .orderBy(desc(alumniProfiles.completedAt), desc(alumniProfiles.id))
          .limit(150)
      : [];
  const [rubric, roster, selfAlumni] = await Promise.all([
    rubricPromise,
    rosterPromise,
    selfAlumniPromise,
  ]);
  return (
    <>
      <PageHeader title={title} />
      <form method="get" className="surface flex flex-wrap items-end gap-3 p-4">
        <Select
          name="batch"
          label="Batch"
          value={batchId}
          options={[
            empty,
            ...choices.map((x) => ({ value: x.id, label: x.label })),
          ]}
        />
        {courseList.length > 0 && (
          <Select
            name="course"
            label="Course rubric editor"
            value={course?.id}
            options={[
              { value: "", label: "Select a course" },
              ...courseList.map((x) => ({ value: x.id, label: x.title })),
            ]}
          />
        )}
        <Button type="submit" variant="secondary">
          Apply
        </Button>
      </form>
      {(area === "completion" ||
        area === "certificates" ||
        area === "documents") && (
        <StaffQueue role={role} area={area} roster={roster} />
      )}
      {course && (
        <AdmissionForm
          action={closureAction}
          label="Publish rubric and eligibility rules"
        >
          <Meta intent="rubric" fields={{ course: course.id }} />
          <h2 className="font-semibold">
            {course.title}
            {rubric ? " · Current version " + rubric.version : ""}
          </h2>
          <p>
            Set the five weights to total 100. Use zero for a category that
            doesn’t apply.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {scoreCategories.map((key) => (
              <Text
                key={key}
                name={key}
                label={key[0].toUpperCase() + key.slice(1) + " weight (%)"}
                type="number"
                required
                value={rubric?.weights[key] ?? 0}
              />
            ))}
          </div>
          <Text
            name="minimum"
            label="Minimum attendance (%)"
            value={rubric?.rules.attendance ?? 0}
            type="number"
            required
          />
          <Checkbox
            name="curriculum"
            defaultChecked={rubric?.rules.curriculum ?? true}
            label="Require all mandatory lessons"
          />
          <Checkbox
            name="requireTasks"
            defaultChecked={rubric?.rules.assignments}
            label="Require finalized assignments"
          />
          <Checkbox
            name="requireExams"
            defaultChecked={rubric?.rules.assessments}
            label="Require published assessments"
          />
          <Checkbox
            name="requireProjects"
            defaultChecked={rubric?.rules.projects}
            label="Require approved projects"
          />
          <Checkbox
            name="requireFeedback"
            defaultChecked={rubric?.rules.feedback ?? true}
            label="Require mentor feedback"
          />
        </AdmissionForm>
      )}
      {area === "documents" && (
        <SectionCard
          title="Document templates"
          description="Each template is versioned. Publishing a new version only affects documents issued afterwards."
        >
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {activeDocumentKinds.map((kind) => (
              <Link
                className="surface flex items-center justify-between gap-3 p-4 hover:border-primary"
                key={kind}
                href={"/admin/documents/templates?kind=" + kind}
              >
                <span className="font-semibold">{defaultTitles[kind]}</span>
                <span className="text-sm text-primary">Edit template</span>
              </Link>
            ))}
          </div>
        </SectionCard>
      )}
      {batchId && area === "alumni" && (
        <AdmissionForm action={closureAction} label="Archive selected batch">
          <Meta intent="archive-batch" fields={{ batch: batchId }} />
          <p>
            The archive keeps enrolled interns’ history and documents
            accessible.
          </p>
        </AdmissionForm>
      )}
      {area !== "completion" &&
        area !== "certificates" &&
        area !== "documents" && (
          <>
            {!roster.length && <p>No matching enrollments.</p>}
            <div className="grid gap-2 sm:grid-cols-2">
              {roster.map((row) =>
                role === "admin" && area === "alumni" ? (
                  <div
                    key={row.id}
                    className="surface flex flex-wrap items-center justify-between gap-3 p-4 hover:border-primary"
                  >
                    <Link
                      className="grid min-w-0 gap-1"
                      href={"/" + role + "/" + area + "/" + row.id}
                    >
                      <span className="font-semibold text-primary">
                        {row.name}
                      </span>
                      <span className="text-sm capitalize">
                        {row.batch} · {pretty(row.state)}
                      </span>
                    </Link>
                    <Button asChild variant="outline">
                      <Link href={"/admin/documents/" + row.id}>
                        Issue document
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <Link
                    key={row.id}
                    className="surface grid gap-1 p-4 hover:border-primary"
                    href={"/" + role + "/" + area + "/" + row.id}
                  >
                    <span className="font-semibold text-primary">
                      {row.name}
                    </span>
                    <span className="text-sm capitalize">
                      {row.batch} · {pretty(row.state)}
                    </span>
                  </Link>
                ),
              )}
            </div>
          </>
        )}
      {role === "admin" && area === "alumni" && (
        <DataTable
          title="Student Corner registrations"
          filterKeys={["program", "year"]}
          columns={[
            { key: "name", label: "Name" },
            { key: "email", label: "Email" },
            { key: "phone", label: "Phone" },
            { key: "program", label: "Program" },
            { key: "batch", label: "Batch" },
            { key: "year", label: "Year" },
            { key: "college", label: "College" },
            { key: "degree", label: "Degree" },
          ]}
          rows={selfAlumni.map((item) => ({
            id: item.id,
            cells: {
              name: item.name,
              email: item.email,
              phone: item.phone,
              program: item.program,
              batch: item.batch,
              year: item.year ? String(item.year) : "",
              college: item.college,
              degree: item.degree,
            },
          }))}
          rowActions={Object.fromEntries(
            selfAlumni.map((item) => [
              item.id,
              <Button key={item.id} asChild variant="outline">
                <Link href={"/admin/alumni/student/" + item.id}>
                  Issue document
                </Link>
              </Button>,
            ]),
          )}
          empty="No Student Corner registrations yet."
        />
      )}
    </>
  );
}

type RosterRow = { id: string; name: string; batch: string; state: string };
/** KPI row plus a work queue for the staff completion, certificate and document screens. Reads only rows already scoped to the actor's batches. */
async function StaffQueue({
  role,
  area,
  roster,
}: {
  role: Role;
  area: "completion" | "certificates" | "documents";
  roster: RosterRow[];
}) {
  const db = getDb();
  const ids = roster.map((row) => row.id);
  const [recs, docs] = await Promise.all([
    area === "completion" && ids.length
      ? db
          .select({
            enrollmentId: recommendations.enrollmentId,
            kind: recommendations.kind,
          })
          .from(recommendations)
          .where(inArray(recommendations.enrollmentId, ids))
          .orderBy(desc(recommendations.createdAt), desc(recommendations.id))
      : [],
    area !== "completion" && ids.length
      ? db
          .select({
            enrollmentId: issuedDocuments.enrollmentId,
            kind: issuedDocuments.kind,
            revokedAt: issuedDocuments.revokedAt,
          })
          .from(issuedDocuments)
          .where(inArray(issuedDocuments.enrollmentId, ids))
      : [],
  ]);
  const latest = new Map<string, string>();
  for (const rec of recs)
    if (!latest.has(rec.enrollmentId)) latest.set(rec.enrollmentId, rec.kind);
  const live = docs.filter((doc) => !doc.revokedAt);
  const href = (row: RosterRow) => "/" + role + "/" + area + "/" + row.id;
  if (area === "completion") {
    const ready = roster.filter((row) =>
      ["hire", "complete"].includes(latest.get(row.id) ?? ""),
    );
    const waiting = roster.filter((row) => !latest.has(row.id));
    const rest = roster.filter((row) => !ready.includes(row));
    return (
      <>
        <section
          className="grid grid-cols-2 gap-3 xl:grid-cols-4"
          aria-label="Completion summary"
        >
          <StatTile
            value={ready.length}
            label="Recommended to complete"
            highlight={ready.length > 0}
          />
          <StatTile
            value={waiting.length}
            label="Awaiting mentor recommendation"
          />
          <StatTile
            value={
              roster.filter(
                (row) => row.state === "on_hold" || row.state === "extended",
              ).length
            }
            label="On hold or extended"
          />
          <StatTile value={roster.length} label="Open enrollments" />
        </section>
        <QueueSection
          title="Ready to complete"
          description={
            role === "admin"
              ? "The mentor recommended completion. Eligibility checks run again when you record the decision."
              : "You recommended completion. An admin records the final decision."
          }
          rows={ready}
          href={href}
          badge={(row) => pretty(latest.get(row.id) ?? "")}
          empty="No interns are recommended for completion yet."
        />
        <QueueSection
          title="In progress"
          rows={rest}
          href={href}
          badge={(row) =>
            latest.has(row.id)
              ? pretty(latest.get(row.id)!)
              : "No recommendation"
          }
          empty="No other open enrollments."
        />
      </>
    );
  }
  const certified = new Set(
    live
      .filter((doc) => doc.kind === "certificate")
      .map((doc) => doc.enrollmentId),
  );
  const withDocs = new Set(live.map((doc) => doc.enrollmentId));
  const done = area === "certificates" ? certified : withDocs;
  const todo = roster.filter((row) => !done.has(row.id));
  return (
    <>
      <section
        className="grid grid-cols-2 gap-3 xl:grid-cols-4"
        aria-label={
          area === "certificates" ? "Certificate summary" : "Document summary"
        }
      >
        <StatTile
          value={todo.length}
          label={
            area === "certificates"
              ? "Completed without a certificate"
              : "No documents issued"
          }
          highlight={todo.length > 0}
        />
        <StatTile
          value={live.filter((doc) => doc.kind === "certificate").length}
          label="Certificates issued"
        />
        <StatTile value={live.length} label="Documents in force" />
        <StatTile value={docs.length - live.length} label="Revoked" />
      </section>
      <QueueSection
        title={
          area === "certificates"
            ? "Ready for a certificate"
            : "Ready for documents"
        }
        rows={todo}
        href={href}
        badge={() => "pending"}
        empty={
          area === "certificates"
            ? "Every completed intern has a certificate."
            : "Every intern in this view has at least one document."
        }
      />
      <QueueSection
        title="Issued"
        rows={roster.filter((row) => done.has(row.id))}
        href={href}
        badge={() => "issued"}
        empty="Nothing issued yet."
      />
    </>
  );
}
function QueueSection({
  title,
  description,
  rows,
  href,
  badge,
  empty,
}: {
  title: string;
  description?: string;
  rows: RosterRow[];
  href: (row: RosterRow) => string;
  badge: (row: RosterRow) => string;
  empty: string;
}) {
  return (
    <SectionCard
      title={
        <>
          {title}{" "}
          <span className="tabular-nums text-muted-foreground">
            {rows.length}
          </span>
        </>
      }
      description={description}
    >
      {rows.length ? (
        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((row) => (
            <li key={row.id}>
              <Link
                className="surface grid h-full gap-1 p-4 hover:border-primary"
                href={href(row)}
              >
                <span className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-primary">{row.name}</span>
                  <StatusBadge status={badge(row)} />
                </span>
                <span className="text-sm text-muted-foreground">
                  <span>{row.batch}</span> ·{" "}
                  <span className="capitalize">{pretty(row.state)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{empty}</p>
      )}
    </SectionCard>
  );
}

export async function ClosureDetail({
  role,
  area,
  enrollmentId,
  previewKind,
  documentId,
}: {
  role: Role;
  area: StaffArea;
  enrollmentId: string;
  previewKind?: string;
  documentId?: string;
}) {
  const actor = await requireWorkspace(role),
    db = getDb();
  if (!id.safeParse(enrollmentId).success) notFound();
  const record = await enrollmentRecord(db, enrollmentId).catch((error) => {
    if (error instanceof AdmissionError) notFound();
    throw error;
  });
  const { batch, enrollment, profile } = record;
  if (role === "mentor" && batch.mentorId !== actor.id) notFound();
  const fields = { batch: batch.id, enrollment: enrollment.id };
  const now = localClock(new Date(), batch.timeZone).day;
  const path = "/" + role + "/" + area + "/" + enrollment.id;
  const nav = (
    <nav className="tool-links" aria-label="Enrollment records">
      <Link href={"/" + role + "/" + area}>Back to list</Link>
      {[
        "performance",
        "completion",
        ...(role === "admin" ? ["documents", "alumni"] : []),
      ]
        .filter((item) => item !== area)
        .map((item) => (
          <Link
            key={item}
            className="capitalize"
            href={"/" + role + "/" + item + "/" + enrollment.id}
          >
            {item === "alumni" ? "Students" : item}
          </Link>
        ))}
    </nav>
  );
  let content;
  if (area === "documents" || area === "certificates") {
    const kind = activeDocumentKinds.find((kind) => kind === previewKind);
    const docs = await db
      .select()
      .from(issuedDocuments)
      .where(
        and(
          eq(issuedDocuments.enrollmentId, enrollment.id),
          area === "certificates"
            ? eq(issuedDocuments.kind, "certificate")
            : inArray(issuedDocuments.kind, [...activeDocumentKinds]),
        ),
      )
      .orderBy(desc(issuedDocuments.createdAt), desc(issuedDocuments.id));
    const education =
      area === "documents"
        ? await db
            .select({
              id: collegeDocuments.id,
              name: collegeDocuments.fileName,
            })
            .from(collegeDocuments)
            .where(
              and(
                eq(collegeDocuments.enrollmentId, enrollment.id),
                eq(collegeDocuments.status, "clean"),
              ),
            )
        : [];
    const original = documentId
      ? docs.find(
          (doc) => doc.id === documentId && doc.kind === kind && doc.revokedAt,
        )
      : undefined;
    const preview = kind
      ? await previewDocument(db, actor.id, enrollment.id, kind).catch(
          (error) => {
            if (error instanceof AdmissionError)
              return { error: error.message };
            throw error;
          },
        )
      : undefined;
    content = (
      <>
        <nav className="chip-filter" aria-label="Document types">
          {(area === "certificates"
            ? (["certificate"] as const)
            : activeDocumentKinds
          ).map((value) => (
            <Link
              key={value}
              className="chip"
              aria-current={value === kind ? "true" : undefined}
              href={path + "?preview=" + value}
            >
              {defaultTitles[value]}
            </Link>
          ))}
        </nav>
        {preview &&
          ("error" in preview ? (
            <Panel>
              <p>{preview.error}</p>
            </Panel>
          ) : (
            <SectionCard
              title={preview.title}
              description={
                "Preview · " +
                preview.context.organization +
                " · " +
                preview.context.issuedOn
              }
            >
              <p className="whitespace-pre-wrap rounded-[var(--radius-control)] bg-muted p-4 text-sm leading-6">
                {preview.body}
              </p>
              <AdmissionForm
                action={closureAction}
                id="issue-document"
                label={original ? "Issue replacement" : "Issue PDF"}
                bare
                hideSubmit
              >
                <Meta
                  intent="issue"
                  fields={{
                    enrollment: enrollment.id,
                    kind: kind!,
                    replaces: original?.id ?? "",
                  }}
                />
                {(preview.missing.length > 0 ||
                  (kind === "certificate" && !preview.scorePublished)) && (
                  <div className="grid gap-3 rounded-[var(--radius-control)] border border-border p-4 sm:grid-cols-2">
                    <p className="text-sm font-semibold sm:col-span-2">
                      Pending document details
                    </p>
                    {preview.missing.includes("studentCount") && (
                      <Text
                        name="studentCount"
                        fieldId="issue-studentCount"
                        label="Number of students"
                        type="number"
                        hint="Shown in the LoI: up to N students."
                        required
                      />
                    )}
                    {preview.missing.includes("college") && (
                      <Text
                        name="college"
                        fieldId="issue-college"
                        label="College / institution"
                        required
                      />
                    )}
                    {preview.missing.includes("degree") && (
                      <Text
                        name="degree"
                        fieldId="issue-degree"
                        label="Degree / department"
                        required
                      />
                    )}
                    {preview.missing.includes("phone") && (
                      <Text
                        name="phone"
                        fieldId="issue-phone"
                        label="Phone number"
                        type="tel"
                        required
                      />
                    )}
                    {kind === "certificate" && !preview.scorePublished && (
                      <Select
                        name="grade"
                        label="Grade (optional)"
                        value=""
                        options={[
                          { value: "", label: "Omit grade" },
                          ...allowedGrades.map((grade) => ({
                            value: grade,
                            label: grade,
                          })),
                        ]}
                        hint="No published scorecard yet; leave blank to omit the grade phrase."
                      />
                    )}
                  </div>
                )}
                <div>
                  <ConfirmDialog
                    trigger={original ? "Issue replacement" : "Issue PDF"}
                    formId="issue-document"
                    confirmLabel={original ? "Issue replacement" : "Issue PDF"}
                    title={
                      original ? "Issue a replacement?" : "Issue this document?"
                    }
                    description={
                      <>
                        This creates a numbered PDF for{" "}
                        <strong>{profile.name}</strong> and makes it available
                        to them. Issued documents can be revoked but not edited.
                      </>
                    }
                  />
                </div>
              </AdmissionForm>
            </SectionCard>
          ))}
        <DocumentList
          docs={docs.filter(
            (doc) =>
              !doc.revokedAt ||
              !docs.some((candidate) => candidate.replacedId === doc.id),
          )}
          admin
        />
        {education.length > 0 && (
          <Panel>
            <h2 className="font-semibold">College documents</h2>
            {education.map((item) => (
              <TaskDownload
                key={item.id}
                collegeFileId={item.id}
                label={"Download " + item.name}
              />
            ))}
          </Panel>
        )}
        {docs
          .filter(
            (doc) =>
              doc.revokedAt &&
              !docs.some((candidate) => candidate.replacedId === doc.id),
          )
          .map((doc) => (
            <Link
              className={links}
              key={doc.id}
              href={path + "?preview=" + doc.kind + "&document=" + doc.id}
            >
              Replace {doc.number}
            </Link>
          ))}
      </>
    );
  } else if (area === "alumni") {
    if (ongoing(enrollment.state)) notFound();
    const outcomes = await db
      .select()
      .from(hiringHistory)
      .where(eq(hiringHistory.enrollmentId, enrollment.id))
      .orderBy(desc(hiringHistory.createdAt));
    content = (
      <>
        <Panel>
          <h2 className="font-semibold">Historical enrollment</h2>
          <p>
            {enrollment.startsOn} to {enrollment.endsOn} ·{" "}
            {pretty(enrollment.state)}
          </p>
        </Panel>
        {outcomes.map((outcome) => (
          <Panel key={outcome.id}>
            <h3 className="font-semibold capitalize">{outcome.kind}</h3>
            <p>{outcome.note}</p>
          </Panel>
        ))}
        {enrollment.state === "completed" && (
          <AdmissionForm action={closureAction} label="Record hiring outcome">
            <Meta intent="hiring" fields={fields} />
            <Select
              name="kind"
              label="Hiring outcome"
              options={options(hiringKind.enumValues)}
              required
            />
            <Text name="note" label="Outcome notes" area required />
          </AdmissionForm>
        )}
      </>
    );
  } else {
    const [data, cardRows, feedback, recommendation, decisions, reflection] =
      await Promise.all([
        performanceEvidence(db, record),
        db
          .select()
          .from(scorecards)
          .where(eq(scorecards.enrollmentId, enrollment.id))
          .orderBy(desc(scorecards.version))
          .limit(12),
        db
          .select()
          .from(weeklyFeedback)
          .where(eq(weeklyFeedback.enrollmentId, enrollment.id))
          .orderBy(desc(weeklyFeedback.weekOf), desc(weeklyFeedback.createdAt))
          .limit(40),
        latestRecommendation(db, enrollment.id),
        db
          .select()
          .from(completionDecisions)
          .where(eq(completionDecisions.enrollmentId, enrollment.id))
          .orderBy(desc(completionDecisions.createdAt)),
        db
          .select()
          .from(internReflections)
          .where(eq(internReflections.enrollmentId, enrollment.id)),
      ]);
    const open = ongoing(enrollment.state);
    if (area === "performance") {
      content = (
        <>
          {open && (
            <>
              <h2 className="font-semibold">
                Current evidence
                {data.rubric ? " · Rubric version " + data.rubric.version : ""}
              </h2>
              <Score components={data.components} overall={data.overallBps} />
              {data.rubric && (
                <AdmissionForm
                  action={closureAction}
                  label="Publish scorecard version"
                >
                  <Meta intent="scorecard" fields={fields} />
                </AdmissionForm>
              )}
              <AdmissionForm
                action={closureAction}
                label="Record weekly feedback"
              >
                <Meta intent="feedback" fields={fields} />
                <Text
                  name="weekOf"
                  label="Feedback date"
                  type="date"
                  value={now}
                  required
                />
                <Text
                  name="conduct"
                  label="Conduct score (0 to 100)"
                  type="number"
                />
                <Text name="strengths" label="Strengths" area required />
                <Text name="improvements" label="Improvements" area required />
                <Text name="actions" label="Next actions" area required />
                <Text name="privateNote" label="Internal notes" area />
              </AdmissionForm>
            </>
          )}
          {cardRows.map((card) => (
            <section className="grid gap-2" key={card.id}>
              <h2 className="font-semibold">
                Published version {card.version} ·{" "}
                {formatDate(card.createdAt, batch.timeZone)}
              </h2>
              <Score components={card.components} overall={card.overallBps} />
            </section>
          ))}
          <h2 className="font-semibold">Weekly feedback history</h2>
          {feedback.map((item) => (
            <Panel key={item.id}>
              <p>
                {item.weekOf} · {item.conduct ?? "Conduct score unavailable"}
              </p>
              <p>{item.strengths}</p>
              <p>{item.improvements}</p>
              <p>{item.actions}</p>
              {item.privateNote && <p>Internal notes · {item.privateNote}</p>}
            </Panel>
          ))}
        </>
      );
    } else {
      const blockers = [...data.blockers];
      if (
        !recommendation ||
        recommendation.authorId !== batch.mentorId ||
        !["hire", "complete"].includes(recommendation.kind)
      )
        blockers.push("The assigned mentor needs to recommend completion.");
      content = (
        <>
          <Panel>
            <h2 className="font-semibold">
              Eligibility · {pretty(enrollment.state)}
            </h2>
            <p>
              {data.requiredLessons.completed} of {data.requiredLessons.total}{" "}
              required lessons complete
            </p>
            {open &&
              (blockers.length ? (
                <ul className="list-disc pl-5">
                  {blockers.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              ) : (
                <p>Ready for an admin decision.</p>
              ))}
          </Panel>
          {recommendation && (
            <Panel>
              <h2 className="font-semibold capitalize">
                Mentor recommendation · {recommendation.kind}
              </h2>
              <p>{recommendation.feedback}</p>
              {recommendation.privateNote && (
                <p>Internal notes · {recommendation.privateNote}</p>
              )}
            </Panel>
          )}
          {reflection[0] && (
            <Panel>
              <h2 className="font-semibold">Intern feedback</h2>
              <p>{reflection[0].body}</p>
            </Panel>
          )}
          {decisions.map((item) => (
            <Panel key={item.id}>
              <h2 className="font-semibold capitalize">{item.kind}</h2>
              <p>{item.reason}</p>
              <p>End date · {item.recordedEndsOn}</p>
            </Panel>
          ))}
          {open && batch.mentorId === actor.id && (
            <AdmissionForm action={closureAction} label="Record recommendation">
              <Meta intent="recommend" fields={fields} />
              <Select
                name="kind"
                label="Recommendation"
                options={options(recommendationKind.enumValues)}
                required
              />
              <Text
                name="feedback"
                label="Final mentor feedback"
                area
                required
              />
              <Text name="privateNote" label="Internal notes" area />
            </AdmissionForm>
          )}
          {role === "admin" && open && (
            <AdmissionForm
              action={closureAction}
              label="Record enrollment decision"
            >
              <Meta intent="decision" fields={fields} />
              <Select
                name="kind"
                label="Decision"
                options={options(
                  closureDecision.enumValues.filter(
                    (item) => item !== "completed" || !blockers.length,
                  ),
                )}
                required
              />
              <Text
                name="endsOn"
                label="New end date for an extension"
                type="date"
              />
              <Text
                name="reason"
                label="Decision reason shared with intern"
                area
                required
              />
            </AdmissionForm>
          )}
          {role === "admin" && enrollment.state === "completed" && (
            <Link
              className={links}
              href={
                "/admin/certificates/" + enrollment.id + "?preview=certificate"
              }
            >
              Prepare completion certificate
            </Link>
          )}
        </>
      );
    }
  }
  return (
    <>
      <PageHeader
        title={profile.name}
        description={record.course.title + " · " + batch.label}
      />
      {nav}
      {content}
    </>
  );
}

export async function AlumniDocumentDesk({
  alumniId,
  previewKind,
  documentId,
}: {
  alumniId: string;
  previewKind?: string;
  documentId?: string;
}) {
  const actor = await requireWorkspace("admin");
  if (!id.safeParse(alumniId).success) notFound();
  const db = getDb();
  const [profile] = await db
    .select({
      id: alumniProfiles.id,
      name: alumniProfiles.name,
      email: user.email,
      phone: alumniProfiles.phone,
      program: alumniProfiles.program,
      batch: alumniProfiles.batch,
      year: alumniProfiles.internshipYear,
      college: alumniProfiles.college,
      degree: alumniProfiles.degree,
      completedAt: alumniProfiles.completedAt,
    })
    .from(alumniProfiles)
    .innerJoin(user, eq(user.id, alumniProfiles.userId))
    .where(eq(alumniProfiles.id, alumniId))
    .limit(1);
  if (!profile?.completedAt) notFound();

  const kind = activeDocumentKinds.find((value) => value === previewKind);
  const docs = await db
    .select()
    .from(issuedDocuments)
    .where(
      and(
        eq(issuedDocuments.alumniProfileId, profile.id),
        inArray(issuedDocuments.kind, [...activeDocumentKinds]),
      ),
    )
    .orderBy(desc(issuedDocuments.createdAt), desc(issuedDocuments.id));
  const original = documentId
    ? docs.find(
        (doc) => doc.id === documentId && doc.kind === kind && doc.revokedAt,
      )
    : undefined;
  const preview = kind
    ? await previewAlumniDocument(db, actor.id, profile.id, kind).catch(
        (error) => {
          if (error instanceof AdmissionError) return { error: error.message };
          throw error;
        },
      )
    : undefined;
  const basePath = "/admin/alumni/student/" + profile.id;

  return (
    <>
      <BackLink href="/admin/alumni">Students</BackLink>
      <PageHeader
        title={profile.name}
        description={[
          profile.program,
          profile.batch,
          profile.year ? String(profile.year) : "",
          profile.college,
          profile.degree,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      <nav className="chip-filter" aria-label="Document types">
        {activeDocumentKinds.map((value) => (
          <Link
            key={value}
            className="chip"
            aria-current={value === kind ? "true" : undefined}
            href={basePath + "?preview=" + value}
          >
            {defaultTitles[value]}
          </Link>
        ))}
      </nav>
      {preview &&
        ("error" in preview ? (
          <Panel>
            <p>{preview.error}</p>
          </Panel>
        ) : (
          <SectionCard
            title={preview.title}
            description={
              "Preview · " +
              preview.context.organization +
              " · " +
              preview.context.issuedOn
            }
          >
            <p className="whitespace-pre-wrap rounded-[var(--radius-control)] bg-muted p-4 text-sm leading-6">
              {preview.body}
            </p>
            <AdmissionForm
              action={closureAction}
              id="issue-alumni-document"
              label={original ? "Issue replacement" : "Issue PDF"}
              bare
              hideSubmit
            >
              <Meta
                intent="issue-alumni"
                fields={{
                  alumni: profile.id,
                  kind: kind!,
                  replaces: original?.id ?? "",
                }}
              />
              {(preview.missing.length > 0 ||
                kind === "certificate" ||
                kind === "nda") && (
                <div className="grid gap-3 rounded-[var(--radius-control)] border border-border p-4 sm:grid-cols-2">
                  <p className="text-sm font-semibold sm:col-span-2">
                    Document details
                  </p>
                  {preview.missing.includes("startsOn") && (
                    <Text
                      name="startsOn"
                      fieldId="alumni-issue-startsOn"
                      label="Start date"
                      type="date"
                      required
                    />
                  )}
                  {preview.missing.includes("endsOn") && (
                    <Text
                      name="endsOn"
                      fieldId="alumni-issue-endsOn"
                      label="End date"
                      type="date"
                      required
                    />
                  )}
                  {preview.missing.includes("durationWeeks") && (
                    <Text
                      name="durationWeeks"
                      fieldId="alumni-issue-durationWeeks"
                      label="Duration (weeks)"
                      type="number"
                      required
                    />
                  )}
                  {preview.missing.includes("studentCount") && (
                    <Text
                      name="studentCount"
                      fieldId="alumni-issue-studentCount"
                      label="Number of students"
                      type="number"
                      hint="Shown in the LoI: up to N students."
                      required
                    />
                  )}
                  {preview.missing.includes("college") && (
                    <Text
                      name="college"
                      fieldId="alumni-issue-college"
                      label="College / institution"
                      required
                    />
                  )}
                  {preview.missing.includes("degree") && (
                    <Text
                      name="degree"
                      fieldId="alumni-issue-degree"
                      label="Degree / department"
                      required
                    />
                  )}
                  {preview.missing.includes("phone") && (
                    <Text
                      name="phone"
                      fieldId="alumni-issue-phone"
                      label="Phone number"
                      type="tel"
                      required
                    />
                  )}
                  {kind === "nda" && (
                    <Text
                      name="internCode"
                      fieldId="alumni-issue-internCode"
                      label="Intern / enrollment ID (optional)"
                      value={preview.context.internCode}
                    />
                  )}
                  {kind === "certificate" && (
                    <Select
                      name="grade"
                      label="Grade (optional)"
                      value=""
                      options={[
                        { value: "", label: "Omit grade" },
                        ...allowedGrades.map((grade) => ({
                          value: grade,
                          label: grade,
                        })),
                      ]}
                      hint="Leave blank to omit the grade phrase."
                    />
                  )}
                </div>
              )}
              <div>
                <ConfirmDialog
                  trigger={original ? "Issue replacement" : "Issue PDF"}
                  formId="issue-alumni-document"
                  confirmLabel={original ? "Issue replacement" : "Issue PDF"}
                  title={
                    original ? "Issue a replacement?" : "Issue this document?"
                  }
                  description={
                    <>
                      This creates a numbered PDF for{" "}
                      <strong>{profile.name}</strong> and makes it available on
                      their Student Corner dashboard. Issued documents can be
                      revoked but not edited.
                    </>
                  }
                />
              </div>
            </AdmissionForm>
          </SectionCard>
        ))}
      <DocumentList
        docs={docs.filter(
          (doc) =>
            !doc.revokedAt ||
            !docs.some((candidate) => candidate.replacedId === doc.id),
        )}
        admin
      />
      {docs
        .filter(
          (doc) =>
            doc.revokedAt &&
            !docs.some((candidate) => candidate.replacedId === doc.id),
        )
        .map((doc) => (
          <Link
            className={links}
            key={doc.id}
            href={basePath + "?preview=" + doc.kind + "&document=" + doc.id}
          >
            Replace {doc.number}
          </Link>
        ))}
    </>
  );
}

export async function DocumentTemplateEditor({ kind: raw }: { kind?: string }) {
  await requireWorkspace("admin");
  const kind =
    activeDocumentKinds.find((kind) => kind === raw) ?? "certificate";
  const [rawTemplate] = await getDb()
    .select()
    .from(documentTemplates)
    .where(eq(documentTemplates.kind, kind))
    .orderBy(desc(documentTemplates.version))
    .limit(1);
  const template = isLegacySeedTemplate(rawTemplate) ? undefined : rawTemplate;
  return (
    <>
      <BackLink href="/admin/documents">Documents</BackLink>
      <PageHeader
        title={defaultTitles[kind] + " template"}
        description={
          template
            ? "Current version " +
              template.version +
              ". Publishing saves a new version."
            : "No custom version yet. Publishing replaces the built-in wording."
        }
      />
      <nav className="chip-filter" aria-label="Template type">
        {activeDocumentKinds.map((value) => (
          <Link
            key={value}
            className="chip"
            aria-current={value === kind ? "true" : undefined}
            href={"/admin/documents/templates?kind=" + value}
          >
            {defaultTitles[value]}
          </Link>
        ))}
      </nav>
      <AdmissionForm action={closureAction} label="Publish template version">
        <Meta intent="template" fields={{ kind }} />
        <Text
          name="title"
          label="Document title"
          value={template?.title ?? defaultTitles[kind]}
          required
        />
        <TemplateBody
          fields={documentFields.split(", ")}
          value={template?.body ?? ""}
        />
      </AdmissionForm>
    </>
  );
}
