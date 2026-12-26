import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  batches,
  courses,
  curriculumVersions,
  enrollments,
  internProfiles,
  lessonCompletions,
  lessons,
} from "@/db/schema";
import { requireWorkspace } from "@/modules/auth/server";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text } from "@/modules/admissions/fields";
import { id } from "@/modules/admissions/rules";
import { PrivateUpload } from "./task-file";
import { dailyStaff } from "./actions";
import { Meta, SafeMarkdown } from "./ui";
import { Checkbox } from "@/components/ui/checkbox";
import { ChipFilter } from "@/components/chip-filter";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormSection } from "@/components/form-section";
import { SectionCard } from "@/components/section-card";

function LessonFields({ item }: { item?: typeof lessons.$inferSelect }) {
  return (
    <>
      <FormSection
        title="Placement"
        description="Where the lesson sits in the outline and when interns can open it."
      >
        <Text
          name="week"
          label="Week"
          type="number"
          value={item?.week ?? 1}
          required
        />
        <Text
          name="day"
          label="Day"
          type="number"
          value={item?.day ?? 1}
          required
        />
        <Text
          name="position"
          label="Order within the day"
          type="number"
          value={item?.position ?? 1}
          required
        />
        <Text
          name="releaseDay"
          label="Release days after joining"
          type="number"
          value={item?.releaseDay ?? 0}
          required
          hint="0 releases it on the first day."
        />
      </FormSection>
      <FormSection
        title="Lesson"
        description="Interns see this on the lesson page."
        columns={1}
      >
        <Text name="module" label="Module" value={item?.module} required />
        <Text name="title" label="Lesson title" value={item?.title} required />
        <Text
          name="objectives"
          label="Objectives"
          area
          value={item?.objectives}
          required
        />
        <Text
          name="body"
          label="Lesson Markdown"
          area
          rows={12}
          value={item?.body}
          required
        />
        <Text
          name="resourceUrl"
          label="Resource or video link"
          value={item?.resourceUrl}
          type="url"
        />
        <Checkbox
          name="required"
          defaultChecked={item?.required ?? true}
          label="Required for progress"
          description="Required lessons count toward completion."
        />
      </FormSection>
    </>
  );
}

type Lesson = typeof lessons.$inferSelect;
/** Week → day → lesson outline (kit p3), linking each lesson into the editor pane. */
function Outline({
  items,
  selectedId,
  href,
  editable,
}: {
  items: Lesson[];
  selectedId?: string;
  href: (lesson: string) => string;
  editable: boolean;
}) {
  const weeks = [...new Set(items.map((x) => x.week))];
  return (
    <nav aria-label="Curriculum outline" className="curriculum-outline">
      {editable && (
        <Link
          href={href("new")}
          className="curriculum-add"
          aria-current={selectedId === "new" ? "page" : undefined}
        >
          + Add lesson
        </Link>
      )}
      {weeks.length ? (
        weeks.map((week) => (
          <div key={week} className="grid gap-1">
            <h2 className="curriculum-week">Week {week}</h2>
            {[
              ...new Set(
                items.filter((x) => x.week === week).map((x) => x.day),
              ),
            ].map((day) => (
              <div key={day} className="grid gap-0.5">
                <p className="curriculum-day">Day {day}</p>
                <ul className="grid gap-0.5">
                  {items
                    .filter((x) => x.week === week && x.day === day)
                    .map((item) => (
                      <li key={item.id}>
                        <Link
                          href={href(item.id)}
                          className="curriculum-lesson"
                          aria-current={
                            selectedId === item.id ? "page" : undefined
                          }
                        >
                          <span className="truncate">{item.title}</span>
                          <span className="text-xs text-muted-foreground">
                            {item.module}
                            {item.required ? "" : " · Optional"}
                          </span>
                        </Link>
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </div>
        ))
      ) : (
        <p className="px-3 py-4 text-sm text-muted-foreground">
          No lessons yet.
        </p>
      )}
    </nav>
  );
}

export async function CurriculumEditor({
  role,
  target,
  versionId,
  lessonId,
}: {
  role: "admin" | "mentor";
  target: string;
  versionId?: string;
  lessonId?: string;
}) {
  const actor = await requireWorkspace(role);
  if (!id.safeParse(target).success) notFound();
  const db = getDb();
  const [batch] =
    role === "mentor"
      ? await db
          .select()
          .from(batches)
          .where(and(eq(batches.id, target), eq(batches.mentorId, actor.id)))
      : [];
  if (role === "mentor" && !batch) notFound();
  const [course] = await db
    .select()
    .from(courses)
    .where(eq(courses.id, batch?.courseId ?? target));
  if (!course) notFound();
  const versions = await db
    .select()
    .from(curriculumVersions)
    .where(eq(curriculumVersions.courseId, course.id))
    .orderBy(desc(curriculumVersions.version));
  const selected = versionId
    ? versions.find((x) => x.id === versionId)
    : (versions.find((x) => !x.publishedAt) ??
      versions.find((x) => x.id === batch?.curriculumId) ??
      versions[0]);
  if (versionId && !selected) notFound();
  if (
    role === "mentor" &&
    selected?.publishedAt &&
    selected.id !== batch?.curriculumId
  )
    notFound();
  const shown =
    role === "mentor"
      ? versions.filter((x) => !x.publishedAt || x.id === batch?.curriculumId)
      : versions;
  const items = selected
    ? await db
        .select()
        .from(lessons)
        .where(eq(lessons.curriculumId, selected.id))
        .orderBy(
          asc(lessons.week),
          asc(lessons.day),
          asc(lessons.position),
          asc(lessons.id),
        )
    : [];
  const path =
    role === "admin"
      ? `/admin/courses/${target}/curriculum`
      : `/mentor/batches/${target}/curriculum`;
  const context = batch ? { batchId: batch.id } : { batchId: "" };
  const draft = Boolean(selected && !selected.publishedAt);
  // A lesson that was just removed (or a stale link) falls back to the first lesson, or the add form when empty.
  const current =
    lessonId === "new" && draft
      ? undefined
      : (items.find((x) => x.id === lessonId) ?? items[0]);
  const adding = draft && (lessonId === "new" || !items.length);
  const lessonHref = (lesson: string) =>
    `${path}?version=${selected?.id ?? ""}&lesson=${lesson}`;
  const progress = batch
    ? await db
        .select({
          id: enrollments.id,
          name: internProfiles.name,
          total: sql<number>`count(${lessons.id})::int`,
          completed: sql<number>`count(${lessonCompletions.lessonId})::int`,
        })
        .from(enrollments)
        .innerJoin(internProfiles, eq(internProfiles.id, enrollments.profileId))
        .innerJoin(
          batches,
          and(
            eq(batches.id, enrollments.batchId),
            eq(batches.mentorId, actor.id),
          ),
        )
        .leftJoin(
          lessons,
          and(
            eq(lessons.curriculumId, enrollments.curriculumId),
            eq(lessons.required, true),
          ),
        )
        .leftJoin(
          lessonCompletions,
          and(
            eq(lessonCompletions.enrollmentId, enrollments.id),
            eq(lessonCompletions.lessonId, lessons.id),
          ),
        )
        .where(eq(enrollments.batchId, batch.id))
        .groupBy(enrollments.id, internProfiles.name)
        .orderBy(asc(internProfiles.name))
        .limit(250)
    : [];
  const breadcrumbs =
    role === "admin"
      ? [
          { label: "Courses", href: "/admin/courses" },
          { label: course.title, href: `/admin/courses/${course.id}` },
          { label: "Curriculum" },
        ]
      : [
          { label: "Overview", href: "/mentor" },
          {
            label: batch?.label ?? course.title,
            href: `/mentor/batches/${target}`,
          },
          { label: "Curriculum" },
        ];
  return (
    <>
      <PageHeader
        eyebrow="Curriculum"
        title={course.title}
        breadcrumbs={breadcrumbs}
        context={[
          selected
            ? `Version ${selected.version} · ${selected.publishedAt ? "Published" : "Draft"}`
            : "No versions yet",
          `${items.length} lesson${items.length === 1 ? "" : "s"}`,
        ]}
        actions={
          role === "admin" && selected && draft ? (
            <ConfirmDialog
              trigger="Publish version"
              formId="publish-curriculum"
              title={`Publish version ${selected.version}?`}
              confirmLabel="Publish and lock"
              description={
                <>
                  Publishing locks the {items.length} lesson
                  {items.length === 1 ? "" : "s"} in this version, so they can
                  no longer be edited. Existing batches keep the version already
                  assigned to them; new batches can choose this one.
                </>
              }
            />
          ) : undefined
        }
      />
      {shown.length > 0 && (
        <ChipFilter
          label="Curriculum versions"
          options={shown.map((x) => ({
            label: `Version ${x.version} · ${x.publishedAt ? "Published" : "Draft"}`,
            href: `${path}?version=${x.id}`,
            active: x.id === selected?.id,
          }))}
        />
      )}
      {!shown.some((x) => !x.publishedAt) && (
        <AdmissionForm action={dailyStaff} label="Create draft version">
          <h2 className="font-semibold">Start a new draft</h2>
          <p className="text-sm text-muted-foreground">
            Published versions are locked. Copy one into a draft to make
            changes.
          </p>
          <Meta
            intent="draft-curriculum"
            fields={{ ...context, courseId: course.id }}
          />
          <Select
            name="sourceId"
            label="Copy lessons from"
            options={[
              { value: "", label: "Latest version" },
              ...(role === "admin"
                ? versions.filter((x) => x.publishedAt)
                : versions.filter((x) => x.id === batch?.curriculumId)
              ).map((x) => ({ value: x.id, label: `Version ${x.version}` })),
            ]}
          />
        </AdmissionForm>
      )}
      {selected && (
        <div className="curriculum-layout">
          <Outline
            items={items}
            selectedId={adding ? "new" : current?.id}
            href={lessonHref}
            editable={draft}
          />
          <div className="grid min-w-0 content-start gap-4">
            {adding ? (
              <AdmissionForm
                action={dailyStaff}
                label="Add lesson"
                sticky
                note="New lessons appear in the outline after saving."
              >
                <h2 className="text-lg font-semibold">New lesson</h2>
                <Meta
                  intent="lesson"
                  fields={{ ...context, versionId: selected.id }}
                />
                <LessonFields />
              </AdmissionForm>
            ) : (
              current &&
              (draft ? (
                <>
                  <AdmissionForm
                    key={current.id}
                    action={dailyStaff}
                    label="Save lesson"
                    sticky
                    actions={
                      <ConfirmDialog
                        trigger="Remove lesson"
                        triggerVariant="secondary"
                        confirmVariant="danger"
                        formId={`remove-${current.id}`}
                        title="Remove this draft lesson?"
                        confirmLabel="Remove lesson"
                        description={
                          <>
                            This deletes <strong>{current.title}</strong> from
                            the draft. Published versions are not affected.
                          </>
                        }
                      />
                    }
                  >
                    <h2 className="text-lg font-semibold">
                      Week {current.week} · Day {current.day} · {current.title}
                    </h2>
                    <Meta
                      intent="lesson"
                      fields={{
                        ...context,
                        versionId: selected.id,
                        lessonId: current.id,
                      }}
                    />
                    <LessonFields item={current} />
                  </AdmissionForm>
                  <SectionCard
                    title="Private lesson resource"
                    description="Interns download it after it passes scanning."
                  >
                    {current.resourceId && (
                      <p className="text-sm">A scanned file is attached.</p>
                    )}
                    <PrivateUpload
                      scope={{ lessonId: current.id, batchId: batch?.id }}
                    />
                  </SectionCard>
                  <AdmissionForm
                    action={dailyStaff}
                    id={`remove-${current.id}`}
                    hideSubmit
                    className="grid"
                  >
                    <Meta
                      intent="remove-lesson"
                      fields={{
                        ...context,
                        versionId: selected.id,
                        lessonId: current.id,
                      }}
                    />
                  </AdmissionForm>
                </>
              ) : (
                <SectionCard
                  title={current.title}
                  description={`Week ${current.week} · Day ${current.day} · ${current.module}`}
                >
                  <SafeMarkdown body={current.body} />
                </SectionCard>
              ))
            )}
          </div>
        </div>
      )}
      {role === "admin" && selected && draft && (
        <AdmissionForm action={dailyStaff} id="publish-curriculum" hideSubmit>
          <h2 className="font-semibold">Version overview</h2>
          <Meta
            intent="publish-curriculum"
            fields={{ versionId: selected.id }}
          />
          <Text
            name="overview"
            label="Curriculum overview"
            value={selected.overview}
            area
            required
            hint="Required before publishing. Shown on the course page."
          />
        </AdmissionForm>
      )}
      {batch && (
        <DataTable
          key={batch.id}
          title="Required lesson progress"
          context={batch.label}
          selectable={false}
          columns={[
            { key: "name", label: "Intern" },
            { key: "completed", label: "Completed lessons" },
            { key: "total", label: "Required lessons" },
          ]}
          rows={progress.map((row) => ({
            id: row.id,
            cells: {
              name: row.name,
              completed: row.completed,
              total: row.total,
            },
          }))}
          empty="No enrollments in this batch."
        />
      )}
    </>
  );
}
