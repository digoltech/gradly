import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray, isNull, notLike, or } from "drizzle-orm";
import { PublicHeader } from "@/components/public-header";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { EmptyState } from "@/components/empty-state";
import { KeyValueList } from "@/components/key-value-list";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import {
  admissionDocuments,
  allocations,
  alumniProfiles,
  announcementAttachments,
  announcementRecipients,
  assignmentUploads,
  collegeDocuments,
  enrollments,
  internProfiles,
  issuedDocuments,
  projectMembers,
  workFiles,
} from "@/db/schema";
import { formatDate } from "@/lib/dates";
import { ResumeDownload } from "@/modules/admissions/form";
import { AccountForm } from "@/modules/auth/account-form";
import { getIdentity } from "@/modules/auth/server";
import { SignOut } from "@/modules/auth/sign-out";
import {
  activeDocumentKinds,
  defaultTitles,
} from "@/modules/closure/documents";
import { TaskDownload } from "@/modules/daily/task-file";

export const metadata: Metadata = { title: "Student Corner" };
export const dynamic = "force-dynamic";

const pendingSections = [
  {
    title: "Student network",
    description: "Connect with past cohorts and batchmates.",
  },
  {
    title: "Jobs & referrals",
    description: "Career openings and student referral requests.",
  },
  {
    title: "Events & mentorship",
    description: "Reunions, guest talks, and mentoring current batches.",
  },
] as const;

export default async function AlumniCorner({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string }>;
}) {
  const identity = await getIdentity();
  const query = await searchParams;

  if (identity) {
    if (!identity.emailVerified) redirect("/verify-email");
    const db = getDb();
    const [[alumniProfile], [internProfile]] = await Promise.all([
      db
        .select()
        .from(alumniProfiles)
        .where(eq(alumniProfiles.userId, identity.id))
        .limit(1),
      db
        .select()
        .from(internProfiles)
        .where(eq(internProfiles.userId, identity.id))
        .limit(1),
    ]);

    const internEnrollments = internProfile
      ? await db
          .select({
            id: enrollments.id,
            applicationId: enrollments.applicationId,
            state: enrollments.state,
          })
          .from(enrollments)
          .where(eq(enrollments.profileId, internProfile.id))
      : [];
    const isCompletedIntern = internEnrollments.some(
      (row) => row.state === "completed",
    );

    if (!alumniProfile?.completedAt && !isCompletedIntern) {
      redirect("/alumni/register");
    }

    const enrollmentIds = internEnrollments.map((row) => row.id);
    const applicationIds = internEnrollments.map((row) => row.applicationId);

    const docOwnerFilter =
      enrollmentIds.length && alumniProfile
        ? or(
            inArray(issuedDocuments.enrollmentId, enrollmentIds),
            eq(issuedDocuments.alumniProfileId, alumniProfile.id),
          )
        : enrollmentIds.length
          ? inArray(issuedDocuments.enrollmentId, enrollmentIds)
          : alumniProfile
            ? eq(issuedDocuments.alumniProfileId, alumniProfile.id)
            : undefined;

    const [docs, education, resumes, submissions, projectFiles, notices] =
      await Promise.all([
        docOwnerFilter
          ? db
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
                  docOwnerFilter,
                  inArray(issuedDocuments.kind, [...activeDocumentKinds]),
                  isNull(issuedDocuments.revokedAt),
                ),
              )
              .orderBy(desc(issuedDocuments.createdAt))
          : [],
        enrollmentIds.length
          ? db
              .select({
                id: collegeDocuments.id,
                name: collegeDocuments.fileName,
              })
              .from(collegeDocuments)
              .where(
                and(
                  inArray(collegeDocuments.enrollmentId, enrollmentIds),
                  eq(collegeDocuments.status, "clean"),
                  notLike(collegeDocuments.objectKey, "demo/%"),
                ),
              )
              .orderBy(desc(collegeDocuments.createdAt))
          : [],
        applicationIds.length
          ? db
              .select({
                id: admissionDocuments.id,
                name: admissionDocuments.fileName,
              })
              .from(admissionDocuments)
              .where(
                and(
                  inArray(admissionDocuments.applicationId, applicationIds),
                  eq(admissionDocuments.status, "clean"),
                  notLike(admissionDocuments.objectKey, "demo/%"),
                ),
              )
              .orderBy(desc(admissionDocuments.createdAt))
          : [],
        enrollmentIds.length
          ? db
              .select({
                id: assignmentUploads.id,
                name: assignmentUploads.fileName,
              })
              .from(assignmentUploads)
              .innerJoin(
                allocations,
                eq(allocations.id, assignmentUploads.allocationId),
              )
              .where(
                and(
                  inArray(allocations.enrollmentId, enrollmentIds),
                  eq(assignmentUploads.status, "clean"),
                  notLike(assignmentUploads.objectKey, "demo/%"),
                ),
              )
              .orderBy(desc(assignmentUploads.createdAt))
          : [],
        enrollmentIds.length
          ? db
              .selectDistinct({
                id: workFiles.id,
                name: workFiles.fileName,
              })
              .from(workFiles)
              .innerJoin(
                projectMembers,
                eq(projectMembers.projectId, workFiles.projectId),
              )
              .where(
                and(
                  inArray(projectMembers.enrollmentId, enrollmentIds),
                  eq(workFiles.status, "clean"),
                  notLike(workFiles.objectKey, "demo/%"),
                ),
              )
              .orderBy(workFiles.fileName)
          : [],
        db
          .select({
            id: announcementAttachments.id,
            name: announcementAttachments.fileName,
          })
          .from(announcementAttachments)
          .innerJoin(
            announcementRecipients,
            eq(
              announcementRecipients.announcementId,
              announcementAttachments.announcementId,
            ),
          )
          .where(
            and(
              eq(announcementRecipients.userId, identity.id),
              eq(announcementAttachments.status, "clean"),
              notLike(announcementAttachments.objectKey, "demo/%"),
            ),
          )
          .orderBy(announcementAttachments.fileName),
      ]);

    const relatedCount =
      education.length +
      resumes.length +
      submissions.length +
      projectFiles.length +
      notices.length;

    const displayName =
      alumniProfile?.name ?? internProfile?.name ?? identity.name;
    const validCount = docs.filter((doc) => !doc.revokedAt).length;

    return (
      <>
        <PublicHeader signedIn />
        <main id="main-content" className="public-main" data-density="compact">
          <div className="mx-auto grid max-w-5xl gap-6">
            <PageHeader
              eyebrow="Student dashboard"
              title={`Welcome back, ${displayName}`}
              description={`Signed in as ${identity.email}`}
              context={[
                `${validCount} active ${validCount === 1 ? "document" : "documents"}`,
              ]}
              actions={
                <>
                  <StatusBadge status="Verified student" tone="success" />
                  {alumniProfile?.completedAt && (
                    <Button asChild variant="outline">
                      <Link href="/alumni/register?step=1">Edit details</Link>
                    </Button>
                  )}
                  <SignOut />
                </>
              }
            />

            {query.saved && (
              <p className="status-panel" role="status">
                Your student profile is saved.
              </p>
            )}

            <SectionCard
              title="Documents & certificates"
              description="Download your issued offer letter, letter of intent (LoI), engagement letter & NDA, and completion certificate."
            >
              {docs.length ? (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {docs.map((doc) => (
                    <li
                      key={doc.id}
                      className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-muted/60 p-4"
                    >
                      <div className="grid min-w-0 gap-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-semibold">
                            {defaultTitles[doc.kind]}
                          </h3>
                          <StatusBadge
                            status={doc.revokedAt ? "revoked" : "issued"}
                          />
                        </div>
                        <p className="text-sm text-muted-foreground tabular-nums">
                          {doc.number} ·{" "}
                          {formatDate(doc.createdAt, "Asia/Kolkata")}
                        </p>
                      </div>
                      {!doc.revokedAt && (
                        <Button asChild variant="outline">
                          <a href={"/api/documents/" + doc.id}>Download PDF</a>
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  title="No documents issued yet"
                  description="Offer letters, certificates and other documents appear here once they're issued."
                />
              )}
              {relatedCount > 0 && (
                <div className="grid gap-4 border-t border-border pt-4">
                  {education.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-semibold">
                        College documents
                      </h3>
                      <ul className="grid gap-2">
                        {education.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3"
                          >
                            <p className="min-w-0 truncate text-sm font-medium">
                              {item.name}
                            </p>
                            <TaskDownload
                              collegeFileId={item.id}
                              label="Download"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {resumes.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-semibold">
                        Admission documents
                      </h3>
                      <ul className="grid gap-2">
                        {resumes.map((file) => (
                          <li
                            key={file.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3"
                          >
                            <p className="min-w-0 truncate text-sm font-medium">
                              {file.name}
                            </p>
                            <ResumeDownload id={file.id} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {submissions.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-semibold">
                        Assignment submissions
                      </h3>
                      <ul className="grid gap-2">
                        {submissions.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3"
                          >
                            <p className="min-w-0 truncate text-sm font-medium">
                              {item.name}
                            </p>
                            <TaskDownload
                              documentId={item.id}
                              label="Download"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {projectFiles.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-semibold">
                        Project deliverables
                      </h3>
                      <ul className="grid gap-2">
                        {projectFiles.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3"
                          >
                            <p className="min-w-0 truncate text-sm font-medium">
                              {item.name}
                            </p>
                            <TaskDownload
                              workFileId={item.id}
                              label="Download"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {notices.length > 0 && (
                    <div className="grid gap-2">
                      <h3 className="text-sm font-semibold">
                        Announcement attachments
                      </h3>
                      <ul className="grid gap-2">
                        {notices.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-muted/60 px-4 py-3"
                          >
                            <p className="min-w-0 truncate text-sm font-medium">
                              {item.name}
                            </p>
                            <TaskDownload
                              announcementFileId={item.id}
                              label="Download"
                            />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </SectionCard>

            <section className="grid gap-3" aria-labelledby="student-pending">
              <div className="flex items-center justify-between gap-2">
                <h2 id="student-pending" className="text-lg font-semibold">
                  More student features
                </h2>
                <StatusBadge status="Pending" tone="inactive" />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                {pendingSections.map((section) => (
                  <SectionCard
                    key={section.title}
                    title={section.title}
                    action={
                      <StatusBadge status="Coming soon" tone="inactive" />
                    }
                  >
                    <p className="text-sm text-muted-foreground">
                      {section.description}
                    </p>
                  </SectionCard>
                ))}
              </div>
            </section>

            <SectionCard
              title="Student profile"
              action={
                alumniProfile?.completedAt ? (
                  <Button asChild variant="outline">
                    <Link href="/alumni/register?step=1">Edit details</Link>
                  </Button>
                ) : (
                  <Button asChild variant="outline">
                    <Link href="/intern/enrollments">Enrollment history</Link>
                  </Button>
                )
              }
            >
              <KeyValueList
                items={
                  alumniProfile?.completedAt
                    ? [
                        { label: "Full name", value: alumniProfile.name },
                        { label: "Email", value: identity.email },
                        { label: "Phone number", value: alumniProfile.phone },
                        {
                          label: "Internship program",
                          value: alumniProfile.program,
                        },
                        ...(alumniProfile.batch
                          ? [{ label: "Batch", value: alumniProfile.batch }]
                          : []),
                        {
                          label: "Internship year",
                          value: String(alumniProfile.internshipYear ?? ""),
                        },
                        { label: "College name", value: alumniProfile.college },
                        { label: "Degree name", value: alumniProfile.degree },
                      ]
                    : [
                        {
                          label: "Full name",
                          value: internProfile?.name ?? identity.name,
                        },
                        { label: "Email", value: identity.email },
                        {
                          label: "Intern ID",
                          value: internProfile?.internCode ?? "",
                        },
                        {
                          label: "Phone number",
                          value: internProfile?.phone ?? "",
                        },
                        {
                          label: "College name",
                          value: internProfile?.college ?? "",
                        },
                        {
                          label: "Degree name",
                          value: internProfile?.degree ?? "",
                        },
                        {
                          label: "Graduation year",
                          value: internProfile?.graduationYear ?? "",
                        },
                      ]
                }
              />
            </SectionCard>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <PublicHeader />
      <main id="main-content" className="public-main" data-density="compact">
        <div className="public-split">
          <div className="auth-card grid gap-5" data-align="start">
            <PageHeader
              eyebrow="Student Corner"
              title="Create your student account"
              description="Start by creating an account. After verifying your email, you’ll share your internship details in two short steps and sign in here anytime."
            />
            <AccountForm mode="register" next="/alumni" />
            <p className="auth-alt">
              Already have an account?{" "}
              <Link
                className="font-semibold text-primary"
                href="/login?next=%2Falumni"
              >
                Sign in
              </Link>
            </p>
          </div>
          <aside className="split-panel" aria-label="How Student Corner works">
            <span className="gradmy-hero-pill">Student</span>
            <p className="split-panel-title">Stay connected with Gradmy.</p>
            <ul className="split-panel-list">
              <li>
                <span aria-hidden="true">01</span>
                <span>Create and verify your account with your email.</span>
              </li>
              <li>
                <span aria-hidden="true">02</span>
                <span>
                  Fill in your contact, program, year, college, and degree in 2
                  steps.
                </span>
              </li>
              <li>
                <span aria-hidden="true">03</span>
                <span>
                  Sign in to access your documents, certificates, and student
                  profile.
                </span>
              </li>
            </ul>
            <div className="split-panel-foot">
              <div>
                <strong>2 steps</strong>Quick registration
              </div>
              <div>
                <strong>Verified</strong>Email protected
              </div>
              <div>
                <strong>Private</strong>Visible to Gradmy staff
              </div>
            </div>
          </aside>
        </div>
      </main>
    </>
  );
}
