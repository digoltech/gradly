import Link from "next/link";
import { asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  applicationDecisions,
  applicationRevisions,
  applications,
  courses,
} from "@/db/schema";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { StatusBadge } from "@/components/status-badge";
import { Timeline, type TimelineItem } from "@/components/timeline";
import { Button } from "@/components/ui/button";
import { SignOut } from "@/modules/auth/sign-out";
import { requireIdentity } from "@/modules/auth/server";
import { isEditable } from "@/modules/admissions/rules";

const statusLabel = {
  draft: "Draft",
  pending: "Under review",
  revision: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
} as const;
const statusTone = {
  draft: "inactive",
  pending: "warning",
  revision: "revision",
  approved: "success",
  rejected: "error",
} as const;
const decisionTitle = {
  draft: "Returned to draft",
  pending: "Moved back to review",
  revision: "Changes requested",
  approved: "Application approved",
  rejected: "Application not approved",
} as const;
const decisionDot = {
  draft: "carbon",
  pending: "blue",
  revision: "orange",
  approved: "lime",
  rejected: "orange",
} as const;
const day = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

export default async function ApplicationStatus() {
  const actor = await requireIdentity();
  const db = getDb();
  const list = await db
    .select({ app: applications, title: courses.title })
    .from(applications)
    .innerJoin(courses, eq(courses.id, applications.courseId))
    .where(eq(applications.userId, actor.id))
    .orderBy(desc(applications.createdAt))
    .limit(50);
  const ids = list.map(({ app }) => app.id);
  // Only the applicant's own applications, and only applicant-facing columns (never internal reviewer notes).
  const [revisions, decisions] = ids.length
    ? await Promise.all([
        db
          .select({
            id: applicationRevisions.id,
            applicationId: applicationRevisions.applicationId,
            number: applicationRevisions.number,
            createdAt: applicationRevisions.createdAt,
          })
          .from(applicationRevisions)
          .where(inArray(applicationRevisions.applicationId, ids))
          .orderBy(asc(applicationRevisions.createdAt)),
        db
          .select({
            id: applicationDecisions.id,
            applicationId: applicationDecisions.applicationId,
            status: applicationDecisions.status,
            notes: applicationDecisions.applicantNotes,
            createdAt: applicationDecisions.createdAt,
          })
          .from(applicationDecisions)
          .where(inArray(applicationDecisions.applicationId, ids))
          .orderBy(asc(applicationDecisions.createdAt)),
      ])
    : [[], []];

  function events(appId: string, createdAt: Date): TimelineItem[] {
    const items: (TimelineItem & { at: number })[] = [
      {
        id: `${appId}-start`,
        at: createdAt.getTime(),
        time: day.format(createdAt),
        title: "Application started",
        tone: "carbon",
      },
    ];
    for (const r of revisions)
      if (r.applicationId === appId)
        items.push({
          id: r.id,
          at: r.createdAt.getTime(),
          time: day.format(r.createdAt),
          title:
            r.number === 1
              ? "Submitted for review"
              : `Resubmitted (version ${r.number})`,
          tone: "blue",
        });
    for (const d of decisions)
      if (d.applicationId === appId)
        items.push({
          id: d.id,
          at: d.createdAt.getTime(),
          time: day.format(d.createdAt),
          title: decisionTitle[d.status],
          meta: d.notes || undefined,
          tone: decisionDot[d.status],
        });
    return items.sort((a, b) => a.at - b.at);
  }

  return (
    <div className="grid gap-6" data-auth-wide>
      <PageHeader
        title="Application status"
        description={`Signed in as ${actor.email}`}
        actions={
          <Button asChild variant="outline">
            <Link href="/programs">Browse programs</Link>
          </Button>
        }
      />
      {!list.length && (
        <EmptyState
          title="You haven’t started an application"
          description="Choose a program to start your application. You can save it as a draft and come back any time."
          action={
            <Button asChild>
              <Link href="/programs">Browse programs</Link>
            </Button>
          }
        />
      )}
      {list.map(({ app, title }) => (
        <SectionCard
          key={app.id}
          title={title}
          description={<span className="break-all">Reference {app.id}</span>}
          action={
            <StatusBadge
              status={statusLabel[app.status]}
              tone={statusTone[app.status]}
            />
          }
        >
          {app.applicantFeedback && (
            <p className="status-panel whitespace-pre-wrap">
              {app.applicantFeedback}
            </p>
          )}
          <Timeline items={events(app.id, app.createdAt)} />
          {(isEditable(app.status) || app.status === "approved") && (
            <div className="flex flex-wrap gap-2">
              {isEditable(app.status) && (
                <Button asChild>
                  <Link href={`/application?application=${app.id}`}>
                    {app.status === "revision"
                      ? "Update application"
                      : "Resume application"}
                  </Link>
                </Button>
              )}
              {app.status === "approved" && (
                <Button asChild>
                  <Link href="/intern">Open intern workspace</Link>
                </Button>
              )}
            </div>
          )}
        </SectionCard>
      ))}
      <div className="flex flex-wrap gap-2">
        <SignOut />
      </div>
    </div>
  );
}
