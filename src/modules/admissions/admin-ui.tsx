import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  applicationDecisions,
  applicationRevisions,
  applications,
  batches,
  colleges,
  courses,
  curriculumVersions,
  enrollmentEvents,
  enrollments,
  inquiries,
  inquiryEvents,
  internProfiles,
  registrationForms,
  roleGrant,
  user,
} from "@/db/schema";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormSection } from "@/components/form-section";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { KeyValueList } from "@/components/key-value-list";
import { SectionCard } from "@/components/section-card";
import { StatusBadge } from "@/components/status-badge";
import { Timeline } from "@/components/timeline";
import { AdmissionReportPage } from "./report-ui";
import { reportName } from "./reports";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { requireWorkspace } from "@/modules/auth/server";
import { adminForm } from "./actions";
import { AdmissionForm, ResumeDownload } from "./form";
import { Select, Text, options, type Option } from "./fields";
import { enrollmentStates, id } from "./rules";
import { listBatchOptions } from "./service";
import { Checkbox } from "@/components/ui/checkbox";

const db = getDb;
const inquiryStatuses = [
  "new",
  "contacted",
  "interested",
  "registered",
  "enrolled",
  "closed",
] as const;
const empty = { value: "", label: "Any" };
function Hidden({ intent, keyId }: { intent: string; keyId?: string }) {
  return (
    <>
      <input type="hidden" name="intent" value={intent} />
      {keyId && <input type="hidden" name="id" value={keyId} />}
    </>
  );
}
function values(rows: { id: string; label: string }[]): Option[] {
  return rows.map((x) => ({ value: x.id, label: x.label }));
}
function show(value: string) {
  return value.replaceAll("_", " ");
}
function Card({ children }: { children: React.ReactNode }) {
  return <section className="section-card">{children}</section>;
}
async function people(role: "admin" | "mentor") {
  return values(
    await db()
      .select({ id: user.id, label: user.name })
      .from(user)
      .innerJoin(
        roleGrant,
        and(eq(roleGrant.userId, user.id), eq(roleGrant.role, role)),
      )
      .where(eq(user.status, "active"))
      .orderBy(asc(user.name))
      .limit(200),
  );
}
async function courseOptions() {
  return values(
    await db()
      .select({ id: courses.id, label: courses.title })
      .from(courses)
      .orderBy(asc(courses.title))
      .limit(250),
  );
}
const batchOptions = cache(async function batchOptions(
  courseId?: string,
  currentBatchId?: string,
) {
  return listBatchOptions(db(), { courseId, currentBatchId });
});

export async function AdminIndex({
  section,
  query,
}: {
  section: string;
  query: Record<string, string | undefined>;
}) {
  await requireWorkspace("admin");
  if (section === "registration") return <Registration />;
  const parsed = reportName.safeParse(section);
  if (!parsed.success) notFound();
  return (
    <AdmissionReportPage
      section={parsed.data}
      query={query}
      decisionFields={(batchList) => <DecisionFields batchList={batchList} />}
    />
  );
}

function DecisionFields({ batchList }: { batchList: Option[] }) {
  const hasEligible = batchList.some((option) => !option.disabled);
  const hasIneligible = batchList.some((option) => option.disabled);
  return (
    <>
      <Select
        name="status"
        label="Decision"
        options={options(["approved", "revision", "rejected"])}
        required
      />
      <Select
        name="batchId"
        label="Enrollment batch"
        options={[
          { value: "", label: "Choose a batch for approval" },
          ...batchList,
        ]}
        hint={
          !hasEligible
            ? "No eligible open batch is available for approval. Open a batch with an active mentor, published curriculum, and available seats."
            : hasIneligible
              ? "Ineligible batches are disabled."
              : undefined
        }
      />
      <Text name="note" label="Message to applicant" area />
      <Text name="internal" label="Internal review note" area />
    </>
  );
}
async function Registration() {
  const [forms, collegeList] = await Promise.all([
    db()
      .select()
      .from(registrationForms)
      .orderBy(desc(registrationForms.version))
      .limit(1),
    db().select().from(colleges).orderBy(asc(colleges.name)).limit(100),
  ]);
  return (
    <>
      <PageHeader title="Registration settings" />
      <AdmissionForm action={adminForm} label="Publish form version">
        <Hidden intent="registration" />
        <Text
          name="fields"
          label="Additional questions, one per line. End required questions with *."
          area
          value={forms[0]?.extraFields
            .map((x) => x.label + (x.required ? "*" : ""))
            .join("\n")}
        />
      </AdmissionForm>
      <AdmissionForm action={adminForm} label="Save college">
        <Hidden intent="college" />
        <Text name="name" label="College name" required />
        <Checkbox name="archived" label="Archive this college" />
      </AdmissionForm>
      <DataTable
        title="Colleges"
        filterKeys={["status"]}
        columns={[
          { key: "name", label: "College" },
          { key: "status", label: "Status", status: true },
        ]}
        rows={collegeList.map((college) => ({
          id: college.id,
          cells: {
            name: college.name,
            status: college.archived ? "Archived" : "Active",
          },
        }))}
        empty="No colleges have been added."
      />
    </>
  );
}
export async function AdminDetail({
  section,
  item,
}: {
  section: string;
  item: string;
}) {
  await requireWorkspace("admin");
  const isNew = item === "new";
  if (!isNew && !id.safeParse(item).success) notFound();
  if (section === "courses") {
    const [row] = isNew
      ? []
      : await db().select().from(courses).where(eq(courses.id, item));
    if (!isNew && !row) notFound();
    const versions = row
      ? await db()
          .select()
          .from(curriculumVersions)
          .where(eq(curriculumVersions.courseId, row.id))
          .orderBy(desc(curriculumVersions.version))
      : [];
    return (
      <>
        <PageHeader title={row?.title || "New course"} />
        <AdmissionForm
          action={adminForm}
          submitUrl="/api/workspace/save?operation=course"
          id="course-editor"
          label="Save course"
          sticky
          note={
            row
              ? "Published changes show on the public programs page."
              : "New courses start as drafts until you publish them."
          }
          actions={
            row && (
              <ConfirmDialog
                trigger="Save as new draft"
                triggerVariant="secondary"
                formId="course-editor"
                confirmName="duplicate"
                confirmValue="on"
                title="Save a copy as a new draft?"
                confirmLabel="Create draft copy"
                description={
                  <>
                    This leaves <strong>{row.title}</strong> unchanged and saves
                    these fields as a separate draft course. Give the copy a
                    different public slug first.
                  </>
                }
              />
            )
          }
        >
          <Hidden intent="course" keyId={row?.id} />
          <FormSection
            title="Basics"
            description="How the course appears in the catalog and on applications."
          >
            <Text
              label="Course title"
              name="title"
              value={row?.title}
              required
            />
            <Text
              label="Public slug"
              name="slug"
              value={row?.slug}
              required
              hint="Used in the link, e.g. /programs/full-stack-web."
            />
            <Text
              label="Category"
              name="category"
              value={row?.category}
              required
            />
            <Text
              label="Duration in weeks"
              name="durationWeeks"
              value={row?.durationWeeks}
              type="number"
              required
            />
            <Select
              label="Status"
              name="status"
              options={options(["draft", "published", "archived"])}
              value={row?.status || "draft"}
              required
              hint="Archived courses stop taking applications."
            />
            <Text
              label="Thumbnail URL"
              name="thumbnail"
              value={row?.thumbnail}
              type="url"
            />
          </FormSection>
          <FormSection
            title="Content"
            description="What interns learn and what they need before joining."
            columns={1}
          >
            <Text
              label="Description"
              name="description"
              value={row?.description}
              area
              required
            />
            <Text
              label="Objectives"
              name="objectives"
              value={row?.objectives}
              area
              required
            />
            <Text
              label="Prerequisites"
              name="prerequisites"
              value={row?.prerequisites}
              area
            />
            <Text label="Technology stack" name="stack" value={row?.stack} />
            <Text
              label="Completion requirements"
              name="completionRules"
              value={row?.completionRules}
              area
            />
          </FormSection>
          <FormSection
            title="Registration window"
            description="Applications are accepted between these dates."
          >
            <Text
              label="Registration opens"
              name="opensOn"
              type="date"
              value={row?.opensOn}
            />
            <Text
              label="Registration closes"
              name="closesOn"
              type="date"
              value={row?.closesOn}
            />
          </FormSection>
        </AdmissionForm>
        {row && (
          <div>
            <Button asChild variant="outline">
              <Link href={`/admin/courses/${row.id}/curriculum`}>
                Open curriculum editor
              </Link>
            </Button>
          </div>
        )}
        {row && (
          <AdmissionForm action={adminForm} label="Save curriculum">
            <Hidden intent="curriculum" keyId={row.id} />
            <h2 className="font-semibold">Curriculum versions</h2>
            <p className="text-sm">
              {versions
                .map(
                  (x) =>
                    `Version ${x.version} · ${x.publishedAt ? "Published" : "Draft"}`,
                )
                .join(" · ")}
            </p>
            <Text
              name="overview"
              label="Curriculum overview"
              value={versions[0]?.overview}
              required
              area
            />
            <Checkbox name="publish" label="Publish this version" />
          </AdmissionForm>
        )}
      </>
    );
  }
  if (section === "batches") {
    const [row] = isNew
      ? []
      : await db().select().from(batches).where(eq(batches.id, item));
    if (!isNew && !row) notFound();
    const [programs, mentors, versions] = await Promise.all([
      courseOptions(),
      people("mentor"),
      db()
        .select({
          id: curriculumVersions.id,
          title: courses.title,
          version: curriculumVersions.version,
        })
        .from(curriculumVersions)
        .innerJoin(courses, eq(courses.id, curriculumVersions.courseId))
        .where(sql`${curriculumVersions.publishedAt} is not null`)
        .limit(250),
    ]);
    return (
      <>
        <PageHeader
          title={row?.label || "New batch"}
          actions={
            row ? (
              <Button asChild variant="outline">
                <Link href={`/admin/batches/${row.id}/enrollments`}>
                  View enrollments
                </Link>
              </Button>
            ) : undefined
          }
        />
        {!mentors.length && (
          <p className="status-panel">
            Invite a mentor under Staff & access before saving a batch.
          </p>
        )}
        <AdmissionForm
          action={adminForm}
          id="batch-editor"
          label="Save batch"
          sticky
          note={
            row
              ? "Interns see schedule and joining changes on their next visit."
              : "Draft batches stay hidden from applicants."
          }
          actions={
            row && (
              <ConfirmDialog
                trigger="Save as new draft"
                triggerVariant="secondary"
                formId="batch-editor"
                confirmName="duplicate"
                confirmValue="on"
                title="Save a copy as a new draft batch?"
                confirmLabel="Create draft copy"
                description={
                  <>
                    This leaves <strong>{row.label}</strong> and its enrollments
                    unchanged. Give the copy a different batch name first.
                  </>
                }
              />
            )
          }
        >
          <Hidden intent="batch" keyId={row?.id} />
          <FormSection
            title="Basics"
            description="Course, curriculum and the mentor who runs this batch."
          >
            <Text label="Batch name" name="label" value={row?.label} required />
            <Select
              label="Course"
              name="courseId"
              value={row?.courseId}
              options={programs}
              required
            />
            <Select
              label="Published curriculum"
              name="curriculumId"
              value={row?.curriculumId ?? ""}
              options={[
                { value: "", label: "Pick later for a draft" },
                ...versions.map((x) => ({
                  value: x.id,
                  label: `${x.title} · v${x.version}`,
                })),
              ]}
            />
            <Select
              label="Mentor"
              name="mentorId"
              value={row?.mentorId ?? ""}
              options={mentors}
              required
            />
            <Select
              label="Batch status"
              name="status"
              value={row?.status ?? "draft"}
              options={options([
                "draft",
                "upcoming",
                "active",
                "completed",
                "archived",
              ])}
              required
            />
          </FormSection>
          <FormSection
            title="Schedule"
            description="Dates, time zone and the weekly rhythm."
          >
            <Text
              label="Start date"
              name="startsOn"
              type="date"
              value={row?.startsOn}
              required
            />
            <Text
              label="End date"
              name="endsOn"
              type="date"
              value={row?.endsOn}
              required
            />
            <Text
              label="Timezone"
              name="timeZone"
              value={row?.timeZone || "Asia/Kolkata"}
              required
              hint="IANA name, e.g. Asia/Kolkata."
            />
            <Text
              label="Recurring schedule"
              name="schedule"
              value={row?.schedule}
              required
            />
            <div className="form-wide">
              <Text
                label="Holidays"
                name="holidays"
                value={row?.holidays}
                area
              />
            </div>
          </FormSection>
          <FormSection title="Capacity and mode">
            <Text
              label="Capacity"
              name="capacity"
              type="number"
              value={row?.capacity}
              required
            />
            <Select
              label="Mode"
              name="mode"
              value={row?.mode ?? "remote"}
              options={options(["remote", "onsite", "hybrid"])}
              required
            />
          </FormSection>
          <FormSection
            title="Policy and joining"
            description="Shown to interns when they join."
            columns={1}
          >
            <Text label="Policy" name="policy" value={row?.policy} area />
            <Text
              label="Joining instructions and first activity"
              name="joiningInstructions"
              value={row?.joiningInstructions}
              area
              required
            />
          </FormSection>
        </AdmissionForm>
      </>
    );
  }
  if (section === "inquiries") {
    if (isNew)
      return (
        <>
          <PageHeader title="New contact" />
          <AdmissionForm action={adminForm} label="Record contact">
            <Hidden intent="newInquiry" />
            <Text name="name" label="Full name" required />
            <Text name="email" label="Email" type="email" required />
            <Text name="phone" label="Phone" />
            <Text name="college" label="College" />
            <Select
              name="source"
              label="Source"
              options={options([
                "website",
                "referral",
                "phone",
                "walk-in",
                "other",
              ])}
              required
            />
            <Select
              name="courseId"
              label="Course"
              options={[empty, ...(await courseOptions())]}
            />
            <Text name="message" label="Message" area required />
            <Checkbox
              name="consent"
              required
              label="Contact consent was recorded."
            />
          </AdmissionForm>
        </>
      );
    const [row] = await db()
      .select({ inquiry: inquiries, course: courses.title })
      .from(inquiries)
      .leftJoin(courses, eq(courses.id, inquiries.courseId))
      .where(eq(inquiries.id, item));
    if (!row) notFound();
    const x = row.inquiry;
    const [history, duplicates, owners] = await Promise.all([
      db()
        .select()
        .from(inquiryEvents)
        .where(eq(inquiryEvents.inquiryId, item))
        .orderBy(asc(inquiryEvents.createdAt))
        .limit(100),
      db()
        .select({ id: inquiries.id })
        .from(inquiries)
        .where(
          and(eq(inquiries.email, x.email), sql`${inquiries.id} <> ${x.id}`),
        )
        .limit(10),
      people("admin"),
    ]);
    return (
      <>
        <PageHeader title={x.name} description={`${x.email} · ${x.source}`} />
        <Card>
          <p>{[x.phone, x.college, row.course].filter(Boolean).join(" · ")}</p>
          <p className="whitespace-pre-wrap">{x.message}</p>
          {duplicates.length > 0 && (
            <p className="text-sm">
              Other contacts use this email. Review for duplicates.
            </p>
          )}
          {x.applicationId && (
            <Link
              className="text-primary"
              href={`/admin/applications/${x.applicationId}`}
            >
              Linked application
            </Link>
          )}
        </Card>
        <AdmissionForm action={adminForm}>
          <Hidden intent="inquiry" keyId={x.id} />
          <Select
            name="ownerId"
            label="Assigned owner"
            options={[{ value: "", label: "Unassigned" }, ...owners]}
            value={x.ownerId ?? ""}
          />
          <Select
            name="status"
            label="Status"
            options={options(inquiryStatuses)}
            value={x.status}
            required
          />
          <Text
            name="followUp"
            label="Follow-up date"
            type="date"
            value={x.followUp}
          />
          <Text name="note" label="Contact note or closing reason" area />
          {!x.applicationId && (
            <Checkbox
              name="convert"
              label="Link or create a draft for the verified applicant"
            />
          )}
        </AdmissionForm>
        <Card>
          <h2 className="font-semibold">Contact history</h2>
          {history.map((h) => (
            <div key={h.id}>
              <time className="text-xs">{formatDate(h.createdAt)}</time>
              <p className="whitespace-pre-wrap">{h.note}</p>
            </div>
          ))}
        </Card>
      </>
    );
  }
  if (section === "applications" && !isNew) {
    const [row] = await db()
      .select({
        app: applications,
        course: courses.title,
        applicant: user.email,
      })
      .from(applications)
      .innerJoin(courses, eq(courses.id, applications.courseId))
      .innerJoin(user, eq(user.id, applications.userId))
      .where(eq(applications.id, item));
    if (!row) notFound();
    const [revisions, decisions] = await Promise.all([
      db()
        .select()
        .from(applicationRevisions)
        .where(eq(applicationRevisions.applicationId, item))
        .orderBy(desc(applicationRevisions.number))
        .limit(50),
      db()
        .select()
        .from(applicationDecisions)
        .where(eq(applicationDecisions.applicationId, item))
        .orderBy(desc(applicationDecisions.createdAt))
        .limit(50),
    ]);
    const label = (key: string) =>
      key
        .replace(/([a-z])([A-Z])/g, "$1 $2")
        .replace(/^./, (x) => x.toUpperCase());
    return (
      <>
        <PageHeader
          title="Application review"
          breadcrumbs={[
            { label: "Applications", href: "/admin/applications" },
            { label: row.applicant },
          ]}
          context={[row.course, row.applicant]}
          actions={<StatusBadge status={row.app.status} />}
        />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:items-start">
          <div className="grid gap-4">
            {revisions.map((revision, index) => (
              <SectionCard
                key={revision.id}
                title={`Submission ${revision.number}`}
                description={`Consent recorded ${formatDate(revision.consentAt)}`}
                action={
                  index === 0 ? (
                    <StatusBadge status="latest" tone="info" />
                  ) : undefined
                }
              >
                <KeyValueList
                  items={Object.entries(revision.snapshot)
                    .filter(([key, value]) => key !== "batchId" && value)
                    .map(([key, value]) => ({
                      label: label(key),
                      value: String(value),
                    }))}
                />
                {revision.documentId ? (
                  <ResumeDownload id={revision.documentId} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No resume attached.
                  </p>
                )}
              </SectionCard>
            ))}
          </div>
          <div className="grid gap-4 xl:sticky xl:top-24">
            {row.app.status === "pending" && (
              <AdmissionForm
                action={adminForm}
                id="application-decision"
                hideSubmit
                label="Record decision"
              >
                <Hidden intent="decision" />
                <h2 className="text-lg font-semibold">Decision</h2>
                <p className="text-sm text-muted-foreground">
                  The applicant sees the applicant notes. Internal notes stay
                  with staff.
                </p>
                <input type="hidden" name="applicationId" value={row.app.id} />
                <DecisionFields
                  batchList={await batchOptions(row.app.courseId)}
                />
                <div>
                  <ConfirmDialog
                    trigger="Record decision"
                    formId="application-decision"
                    title="Record this decision?"
                    description={
                      <>
                        This updates <strong>{row.applicant}</strong>&apos;s
                        application for {row.course} and notifies them.
                        Approving enrolls them in the chosen batch.
                      </>
                    }
                    confirmLabel="Record decision"
                  />
                </div>
              </AdmissionForm>
            )}
            <SectionCard title="Decision history">
              {decisions.length ? (
                <ol className="grid gap-3">
                  {decisions.map((d) => (
                    <li
                      key={d.id}
                      className="grid gap-1 rounded-xl bg-muted p-3 text-sm"
                    >
                      <p className="font-semibold first-letter:uppercase">
                        {`${d.status} decision`} ·{" "}
                        <time>{formatDate(d.createdAt)}</time>
                      </p>
                      {d.applicantNotes && (
                        <p className="whitespace-pre-wrap">
                          {d.applicantNotes}
                        </p>
                      )}
                      {d.internalNotes && (
                        <p className="whitespace-pre-wrap text-muted-foreground">
                          Internal: {d.internalNotes}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-sm text-muted-foreground">
                  No decisions yet.
                </p>
              )}
            </SectionCard>
          </div>
        </div>
      </>
    );
  }
  if (section === "interns" && !isNew) {
    const [profile] = await db()
      .select()
      .from(internProfiles)
      .where(eq(internProfiles.id, item));
    if (!profile) notFound();
    const rows = await db()
      .select({
        record: enrollments,
        batch: batches.label,
        course: batches.courseId,
      })
      .from(enrollments)
      .innerJoin(batches, eq(batches.id, enrollments.batchId))
      .where(eq(enrollments.profileId, item))
      .orderBy(desc(enrollments.createdAt));
    const history = rows.length
      ? await db()
          .select()
          .from(enrollmentEvents)
          .where(
            inArray(
              enrollmentEvents.enrollmentId,
              rows.map((x) => x.record.id),
            ),
          )
          .orderBy(desc(enrollmentEvents.createdAt))
          .limit(100)
      : [];
    return (
      <>
        <PageHeader
          title={profile.name}
          breadcrumbs={[
            { label: "Intern directory", href: "/admin/interns" },
            { label: profile.name },
          ]}
          context={[profile.internCode, profile.college]}
        />
        <SectionCard title="Profile" headingLevel={2}>
          <KeyValueList
            items={[
              {
                label: "Degree",
                value: `${profile.degree} · ${profile.graduationYear}`,
              },
              { label: "Phone", value: profile.phone },
              { label: "Portfolio", value: profile.portfolio },
              { label: "Skills", value: profile.skills },
            ]}
          />
        </SectionCard>
        {await Promise.all(
          rows.map(async ({ record, batch, course }) => (
            <SectionCard
              key={record.id}
              title={batch}
              headingLevel={2}
              description={`${record.startsOn} to ${record.endsOn}`}
              action={<StatusBadge status={record.state} />}
            >
              <div>
                <Button asChild variant="outline">
                  <Link href={`/admin/applications/${record.applicationId}`}>
                    Review original application
                  </Link>
                </Button>
              </div>
              <Timeline
                empty="No enrollment changes yet."
                items={history
                  .filter((event) => event.enrollmentId === record.id)
                  .map((event) => ({
                    id: event.id,
                    time: formatDate(event.createdAt),
                    title:
                      event.detail.previousState && event.detail.newState ? (
                        <>
                          {show(event.detail.previousState)} →{" "}
                          {show(event.detail.newState)}
                          {event.detail.newEnd &&
                            event.detail.previousEnd !==
                              event.detail.newEnd && (
                              <> · ends {event.detail.newEnd}</>
                            )}
                        </>
                      ) : (
                        "Enrollment updated"
                      ),
                    meta: event.detail.reason,
                    tone:
                      event.detail.newState === "active"
                        ? "lime"
                        : ["discontinued", "terminated"].includes(
                              event.detail.newState,
                            )
                          ? "orange"
                          : "blue",
                  }))}
              />
              {["upcoming", "active", "extended", "on_hold"].includes(
                record.state,
              ) && (
                <AdmissionForm action={adminForm} label="Update enrollment">
                  <Hidden intent="enrollment" keyId={record.id} />
                  <Select
                    name="batchId"
                    label="Batch"
                    value={record.batchId}
                    options={await batchOptions(course, record.batchId)}
                    required
                  />
                  <Text
                    name="endsOn"
                    label="End date"
                    type="date"
                    value={record.endsOn}
                    required
                  />
                  <Select
                    name="state"
                    label="Enrollment status"
                    value={record.state}
                    options={options(
                      enrollmentStates.filter(
                        (state) =>
                          !["completed", "discontinued", "terminated"].includes(
                            state,
                          ),
                      ),
                    )}
                    required
                  />
                  <Text name="reason" label="Reason for change" required area />
                </AdmissionForm>
              )}
            </SectionCard>
          )),
        )}
      </>
    );
  }
  notFound();
}
