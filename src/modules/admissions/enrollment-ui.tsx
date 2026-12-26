import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  batches,
  courses,
  enrollments,
  internProfiles,
  user,
} from "@/db/schema";
import { DataTable } from "@/components/data-table";
import { FormSection } from "@/components/form-section";
import { StatusBadge } from "@/components/status-badge";
import { Stepper } from "@/components/stepper";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { KeyValueList } from "@/components/key-value-list";
import { SectionCard } from "@/components/section-card";
import { Button } from "@/components/ui/button";
import { formatDay } from "@/lib/dates";
import { InternOverview } from "./intern-overview";
import { requireIdentity, requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "./form";
import { Text } from "./fields";
import { updateIntern } from "./actions";
import { id, unresolvedStates } from "./rules";

export async function InternArea({
  area,
  selected,
}: {
  area: "overview" | "onboarding" | "enrollments";
  selected?: string;
}) {
  const actor = await requireIdentity();
  const db = getDb();
  const matches = await db
    .select({
      profile: {
        internCode: internProfiles.internCode,
        phone: internProfiles.phone,
        skills: internProfiles.skills,
      },
      enrollment: enrollments,
      batch: batches,
      course: courses.title,
      mentor: user.name,
    })
    .from(internProfiles)
    .leftJoin(enrollments, eq(enrollments.profileId, internProfiles.id))
    .leftJoin(batches, eq(batches.id, enrollments.batchId))
    .leftJoin(courses, eq(courses.id, batches.courseId))
    .leftJoin(user, eq(user.id, batches.mentorId))
    .where(eq(internProfiles.userId, actor.id))
    .orderBy(desc(enrollments.startsOn), desc(enrollments.id));
  const profile = matches[0]?.profile;
  if (!profile) redirect("/access-denied");
  const rows = matches.flatMap(({ enrollment, batch, course, mentor }) =>
    enrollment && batch && course !== null
      ? [{ enrollment, batch, course, mentor }]
      : [],
  );
  const active = rows.filter((x) =>
    unresolvedStates.some((state) => state === x.enrollment.state),
  );
  const choice = selected
    ? rows.find((x) => x.enrollment.id === selected)
    : (active[0] ?? rows[0]);
  if (selected && !choice) notFound();
  if (area === "overview") {
    if (!choice)
      return (
        <>
          <PageHeader
            title={`Welcome, ${actor.name.trim().split(/\s+/)[0] || "there"}.`}
            context={[profile.internCode]}
          />
          <EmptyState
            title="No enrollment yet"
            description="Once your application is approved and you're placed in a batch, your course, tasks and attendance will appear here."
            action={
              <Button asChild variant="outline">
                <Link href="/application/status">Check application status</Link>
              </Button>
            }
          />
        </>
      );
    return (
      <InternOverview actor={actor} choice={choice} course={choice.course} />
    );
  }
  const title = { onboarding: "Onboarding", enrollments: "Enrollments" }[area];
  const picker =
    active.length > 1 && area === "onboarding" ? (
      <nav aria-label="Select enrollment" className="flex flex-wrap gap-2">
        {active.map((row) => (
          <Button
            key={row.enrollment.id}
            asChild
            variant={
              row.enrollment.id === choice?.enrollment.id
                ? "secondary"
                : "outline"
            }
          >
            <Link
              aria-current={
                row.enrollment.id === choice?.enrollment.id ? "page" : undefined
              }
              href={`/intern/onboarding?enrollment=${row.enrollment.id}`}
            >
              {row.batch.label}
            </Link>
          </Button>
        ))}
      </nav>
    ) : null;
  return (
    <>
      <PageHeader
        title={title}
        context={
          area === "onboarding" && choice
            ? [choice.course, choice.batch.label]
            : [profile.internCode]
        }
      />
      {picker}
      {area === "enrollments" &&
        (rows.length ? (
          <ul className="task-grid" aria-label="Enrollment history">
            {rows.map(({ enrollment, batch, course }) => {
              const closed = !unresolvedStates.some(
                (state) => state === enrollment.state,
              );
              return (
                <li key={enrollment.id}>
                  <Link
                    href={`/intern/onboarding?enrollment=${enrollment.id}`}
                    className="task-card"
                    data-muted={closed}
                  >
                    <span className="flex items-start justify-between gap-3">
                      <span className="min-w-0 break-words font-semibold">
                        {batch.label}
                      </span>
                      <StatusBadge status={enrollment.state} />
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {course}
                    </span>
                    <span className="text-sm tabular-nums">
                      {formatDay(enrollment.startsOn)} to{" "}
                      {formatDay(enrollment.endsOn)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title="No enrollments yet"
            description="Batches you're placed in appear here, with their dates and status."
          />
        ))}
      {area === "onboarding" && !choice && (
        <EmptyState
          title="No onboarding yet"
          description="Your joining details appear here once you're enrolled in a batch."
        />
      )}
      {area === "onboarding" && choice && (
        <Onboarding
          choice={choice}
          profileReady={Boolean(profile.phone.trim() && profile.skills.trim())}
        />
      )}
    </>
  );
}
type Choice = {
  enrollment: typeof enrollments.$inferSelect;
  batch: typeof batches.$inferSelect;
  course: string;
  mentor: string | null;
};
const onboardingSteps = ["Profile", "Documents", "Batch joining info"];
/** Three steps from kit p1: check the profile, look over issued documents, then read and acknowledge the joining details. */
function Onboarding({
  choice,
  profileReady,
}: {
  choice: Choice;
  profileReady: boolean;
}) {
  const acknowledged = Boolean(choice.enrollment.acknowledgedAt);
  const open = unresolvedStates.some(
    (state) => state === choice.enrollment.state,
  );
  // Documents need no action from the intern, so the stepper moves on once the profile has contact details and skills.
  const current = profileReady ? 2 : 0;
  return (
    <div className="grid gap-6">
      <SectionCard>
        <Stepper steps={onboardingSteps} current={current} />
        {acknowledged && (
          <p className="status-panel mt-4" role="status">
            Onboarding acknowledged.
          </p>
        )}
      </SectionCard>
      <ol className="onboarding-steps">
        <li>
          <SectionCard
            title="1. Profile"
            description="Your phone number and skills help your mentor plan the batch."
            action={
              <StatusBadge status={profileReady ? "complete" : "pending"} />
            }
          >
            <p className="text-sm">
              {profileReady
                ? "Your contact details and skills are filled in."
                : "Add your phone number and skills before the batch starts."}
            </p>
            <div>
              <Button asChild variant={profileReady ? "outline" : "primary"}>
                <Link href="/intern/profile">
                  {profileReady ? "Review profile" : "Complete profile"}
                </Link>
              </Button>
            </div>
          </SectionCard>
        </li>
        <li>
          <SectionCard
            title="2. Documents"
            description="Offer letters and college documents appear once they're issued."
          >
            <p className="text-sm">
              Nothing to upload here. Check your documents any time.
            </p>
            <div>
              <Button asChild variant="outline">
                <Link
                  href={`/intern/documents?enrollment=${choice.enrollment.id}`}
                >
                  View documents
                </Link>
              </Button>
            </div>
          </SectionCard>
        </li>
        <li>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <SectionCard title="3. Batch joining info">
              <KeyValueList
                items={[
                  {
                    label: "Dates",
                    value: `${formatDay(choice.enrollment.startsOn)} to ${formatDay(choice.enrollment.endsOn)}`,
                  },
                  {
                    label: "Mode",
                    value: (
                      <span className="capitalize">{choice.batch.mode}</span>
                    ),
                  },
                  { label: "Timezone", value: choice.batch.timeZone },
                  {
                    label: "Mentor",
                    value: choice.mentor ?? "Not assigned yet",
                  },
                  { label: "Schedule", value: choice.batch.schedule },
                  {
                    label: "Joining instructions",
                    value: choice.batch.joiningInstructions,
                  },
                  { label: "Holidays", value: choice.batch.holidays },
                  { label: "Policies", value: choice.batch.policy },
                ]}
              />
            </SectionCard>
            <SectionCard title="Acknowledgement" className="self-start">
              {acknowledged ? (
                <p className="text-sm text-muted-foreground">
                  You&apos;ve confirmed the joining details.
                </p>
              ) : open ? (
                <>
                  <p className="text-sm text-muted-foreground">
                    Confirm you&apos;ve read the joining details so your mentor
                    knows you&apos;re ready.
                  </p>
                  <AdmissionForm
                    bare
                    action={updateIntern}
                    label="Acknowledge onboarding"
                  >
                    <input type="hidden" name="intent" value="acknowledge" />
                    <input
                      type="hidden"
                      name="id"
                      value={choice.enrollment.id}
                    />
                  </AdmissionForm>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This enrollment is closed.
                </p>
              )}
            </SectionCard>
          </div>
        </li>
      </ol>
    </div>
  );
}
export async function BatchRoster({
  batchId,
  role,
}: {
  batchId: string;
  role: "admin" | "mentor";
}) {
  const actor = await requireWorkspace(role);
  if (!id.safeParse(batchId).success) notFound();
  const [batch] = await getDb()
    .select()
    .from(batches)
    .where(
      and(
        eq(batches.id, batchId),
        role === "mentor" ? eq(batches.mentorId, actor.id) : undefined,
      ),
    );
  if (!batch) notFound();
  const list = await getDb()
    .select({
      id: enrollments.id,
      profile: internProfiles,
      state: enrollments.state,
    })
    .from(enrollments)
    .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
    .where(eq(enrollments.batchId, batch.id))
    .orderBy(asc(internProfiles.name))
    .limit(250);
  return (
    <>
      <PageHeader
        title={batch.label}
        breadcrumbs={
          role === "mentor"
            ? [{ label: "Overview", href: "/mentor" }, { label: batch.label }]
            : [
                { label: "Batches", href: "/admin/batches" },
                { label: batch.label },
              ]
        }
        description="Batch enrollments"
      />
      <nav className="tool-links" aria-label="Batch tools">
        <Link href={`/${role}/attendance?batch=${batch.id}`}>Attendance</Link>
        <Link href={`/${role}/assignments?batch=${batch.id}`}>Assignments</Link>
        <Link href={`/${role}/projects?batch=${batch.id}`}>Projects</Link>
        <Link href={`/${role}/assessments?batch=${batch.id}`}>Assessments</Link>
        {role === "mentor" && (
          <Link href={`/mentor/batches/${batch.id}/curriculum`}>
            Curriculum and progress
          </Link>
        )}
      </nav>
      <DataTable
        key={batch.id}
        title="Batch enrollments"
        context={batch.label}
        filterKeys={["state"]}
        columns={[
          { key: "name", label: "Name" },
          { key: "code", label: "Intern ID" },
          { key: "state", label: "Status", status: true },
        ]}
        rows={list.map(({ id, profile, state }) => ({
          id,
          href:
            role === "admin"
              ? `/admin/interns/${profile.id}`
              : `/mentor/interns/${profile.id}?batch=${batch.id}`,
          cells: {
            name: profile.name,
            code: profile.internCode,
            state: state.replaceAll("_", " "),
          },
        }))}
        empty="No enrollments yet."
      />
    </>
  );
}
export async function AssignedBatches() {
  const actor = await requireWorkspace("mentor");
  const rows = await getDb()
    .select()
    .from(batches)
    .where(
      and(
        eq(batches.mentorId, actor.id),
        inArray(batches.status, ["upcoming", "active", "completed"]),
      ),
    )
    .orderBy(asc(batches.startsOn))
    .limit(100);
  return (
    <DataTable
      title="Assigned batches"
      filterKeys={["state"]}
      columns={[
        { key: "name", label: "Batch" },
        { key: "start", label: "Start date" },
        { key: "end", label: "End date" },
        { key: "state", label: "Status", status: true },
      ]}
      rows={rows.map((batch) => ({
        id: batch.id,
        href: `/mentor/batches/${batch.id}`,
        cells: {
          name: batch.label,
          start: batch.startsOn,
          end: batch.endsOn,
          state: batch.status,
        },
      }))}
      empty="No batches assigned."
    />
  );
}

export async function InternProfile() {
  const actor = await requireIdentity();
  const [profile] = await getDb()
    .select()
    .from(internProfiles)
    .where(eq(internProfiles.userId, actor.id));
  if (!profile) redirect("/access-denied");
  return (
    <>
      <PageHeader title="My profile" context={[profile.internCode]} />
      <AdmissionForm action={updateIntern} label="Save profile" sticky>
        <input type="hidden" name="intent" value="profile" />
        <FormSection
          title="Account details"
          description="Contact the program team to change these."
          columns={1}
        >
          <KeyValueList
            items={[
              { label: "Email", value: actor.email },
              { label: "Intern ID", value: profile.internCode },
              {
                label: "Education",
                value: `${profile.degree}, ${profile.college}`,
              },
              { label: "Graduation year", value: profile.graduationYear },
            ]}
          />
        </FormSection>
        <FormSection
          title="Contact and skills"
          description="How your mentor and the program team reach you."
        >
          <Text
            name="phone"
            label="Phone"
            value={profile.phone}
            type="tel"
            required
          />
          <Text
            name="portfolio"
            label="Portfolio link"
            value={profile.portfolio}
            type="url"
          />
          <div className="form-wide">
            <Text
              name="skills"
              label="Skills"
              value={profile.skills}
              area
              required
            />
          </div>
        </FormSection>
      </AdmissionForm>
    </>
  );
}
