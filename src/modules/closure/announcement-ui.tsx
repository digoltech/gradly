import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { getDb } from "@/db";
import {
  announcementAttachments,
  announcements,
  courses,
  notificationPreferences,
} from "@/db/schema";
import { PaperclipIcon } from "@phosphor-icons/react/dist/ssr/Paperclip";
import { ChipFilter } from "@/components/chip-filter";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { SectionCard } from "@/components/section-card";
import { StatusBadge } from "@/components/status-badge";
import { formatDate } from "@/lib/dates";
import { requireIdentity, requireWorkspace } from "@/modules/auth/server";
import { AdmissionForm } from "@/modules/admissions/form";
import { Select, Text } from "@/modules/admissions/fields";
import { assignedBatchIds } from "@/modules/daily/learning";
import { PrivateUpload } from "@/modules/daily/task-file";
import { Meta } from "@/modules/daily/ui";
import { closureAction } from "./actions";
import { Checkbox } from "@/components/ui/checkbox";

const audienceLabels = {
  company: "Company",
  course: "Course",
  batch: "Batch",
} as const;
const announcementStatus = (item: typeof announcements.$inferSelect) =>
  item.archivedAt
    ? "Archived"
    : item.publishedAt
      ? "Published"
      : item.draft
        ? "Draft"
        : "Scheduled";

export async function Announcements({
  role,
  scope,
}: {
  role: "admin" | "mentor";
  scope?: string;
}) {
  const actor = await requireWorkspace(role),
    db = getDb();
  const batchChoices = await assignedBatchIds(db, actor.id, role === "admin");
  const audience =
    role === "mentor"
      ? "batch"
      : scope === "course" || scope === "batch"
        ? scope
        : "company";
  const [courseChoices, entries] = await Promise.all([
    audience === "course"
      ? db
          .select({ id: courses.id, label: courses.title })
          .from(courses)
          .orderBy(asc(courses.title))
          .limit(300)
      : Promise.resolve([]),
    role === "admin" || batchChoices.length
      ? db
          .select()
          .from(announcements)
          .where(
            role === "mentor"
              ? and(
                  eq(announcements.authorId, actor.id),
                  inArray(
                    announcements.batchId,
                    batchChoices.map((x) => x.id),
                  ),
                )
              : undefined,
          )
          .orderBy(desc(announcements.createdAt), desc(announcements.id))
          .limit(100)
      : Promise.resolve([]),
  ]);
  // Clean attachments for the announcements already listed above (same scope), so cards can show what's attached.
  const files = entries.length
    ? await db
        .select({
          id: announcementAttachments.id,
          announcementId: announcementAttachments.announcementId,
          name: announcementAttachments.fileName,
        })
        .from(announcementAttachments)
        .where(
          and(
            inArray(
              announcementAttachments.announcementId,
              entries.map((x) => x.id),
            ),
            eq(announcementAttachments.status, "clean"),
          ),
        )
    : [];
  const targets = audience === "course" ? courseChoices : batchChoices;
  const batchNames = new Map(batchChoices.map((x) => [x.id, x.label]));
  const path = "/" + role + "/announcements";
  return (
    <>
      <PageHeader
        title="Announcements"
        description="Send updates to a company, course, or batch audience."
      />
      <SectionCard
        title="New announcement"
        id="composer-heading"
        description={
          role === "mentor"
            ? "Mentors post to the batches they're assigned to."
            : "Choose who receives it, then write the update."
        }
      >
        {role === "admin" ? (
          <ChipFilter
            label="Audience"
            options={(["company", "course", "batch"] as const).map((value) => ({
              label: audienceLabels[value],
              href: value === "company" ? path : path + "?scope=" + value,
              active: audience === value,
            }))}
          />
        ) : (
          <p className="text-sm text-muted-foreground">
            Audience ·{" "}
            <span className="font-semibold text-foreground">Batch</span>
          </p>
        )}
        {audience === "company" || targets.length > 0 ? (
          <AdmissionForm action={closureAction} label="Save announcement" bare>
            <Meta intent="announcement" fields={{ scope: audience }} />
            {audience !== "company" && (
              <Select
                name="target"
                label={audience === "course" ? "Course" : "Batch"}
                options={targets.map((x) => ({ value: x.id, label: x.label }))}
                required
              />
            )}
            <Text name="title" label="Title" required />
            <Text name="body" label="Announcement" area rows={6} required />
            <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
              <Text
                name="scheduledAt"
                label="Publish at (UTC). Leave blank to send now."
                type="datetime-local"
              />
              <Checkbox
                name="draft"
                label="Save a draft to add PDF attachments first"
              />
            </div>
          </AdmissionForm>
        ) : (
          <EmptyState
            title={
              audience === "course" ? "No courses yet" : "No batches to post to"
            }
            description={
              audience === "course"
                ? "Create a course before sending a course announcement."
                : "You can post once you're assigned to a batch."
            }
          />
        )}
      </SectionCard>
      <h2 className="text-lg font-semibold">Sent and scheduled</h2>
      {!entries.length && (
        <EmptyState
          title="No announcements yet"
          description="Announcements you save appear here with their status."
        />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {entries.map((item) => {
          const status = announcementStatus(item);
          const attached = files.filter(
            (file) => file.announcementId === item.id,
          );
          const archiveForm = "archive-" + item.id;
          return (
            <SectionCard
              key={item.id}
              title={item.title}
              headingLevel={3}
              action={
                <StatusBadge
                  status={status}
                  tone={status === "Archived" ? "inactive" : undefined}
                />
              }
            >
              <p className="text-sm text-muted-foreground">
                <span className="capitalize">{item.scope}</span>
                {item.batchId && batchNames.has(item.batchId)
                  ? " · " + batchNames.get(item.batchId)
                  : ""}{" "}
                · {formatDate(item.scheduledAt, "Asia/Kolkata")}
              </p>
              <p className="whitespace-pre-wrap text-sm leading-6">
                {item.body}
              </p>
              {attached.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="Attachments">
                  {attached.map((file) => (
                    <li key={file.id} className="chip">
                      <PaperclipIcon size={14} aria-hidden="true" />
                      {file.name}
                    </li>
                  ))}
                </ul>
              )}
              {item.draft && !item.archivedAt && (
                <div className="grid gap-4 border-t border-border pt-4">
                  <PrivateUpload scope={{ announcementId: item.id }} />
                  <AdmissionForm
                    action={closureAction}
                    label="Publish or schedule draft"
                    bare
                  >
                    <Meta
                      intent="publish-announcement"
                      fields={{
                        announcement: item.id,
                        batch: item.batchId ?? "",
                      }}
                    />
                    <Text
                      name="scheduledAt"
                      fieldId={"schedule-" + item.id}
                      label="Publish at (UTC). Leave blank to send now."
                      type="datetime-local"
                    />
                  </AdmissionForm>
                </div>
              )}
              {!item.archivedAt && (
                <AdmissionForm
                  action={closureAction}
                  id={archiveForm}
                  label="Archive announcement"
                  bare
                  hideSubmit
                >
                  <Meta
                    intent="archive-announcement"
                    fields={{
                      announcement: item.id,
                      batch: item.batchId ?? "",
                    }}
                  />
                  <div>
                    <ConfirmDialog
                      trigger="Archive announcement"
                      triggerVariant="outline"
                      formId={archiveForm}
                      confirmVariant="danger"
                      title="Archive this announcement?"
                      confirmLabel="Archive announcement"
                      description={
                        <>
                          This archives <strong>{item.title}</strong>. A
                          scheduled or draft announcement won&apos;t be sent,
                          and archiving can&apos;t be undone here.
                        </>
                      }
                    />
                  </div>
                </AdmissionForm>
              )}
            </SectionCard>
          );
        })}
      </div>
    </>
  );
}

export async function NotificationSettings() {
  const actor = await requireIdentity();
  const [current] = await getDb()
    .select()
    .from(notificationPreferences)
    .where(eq(notificationPreferences.userId, actor.id));
  return (
    <AdmissionForm action={closureAction} label="Save notification preferences">
      <Meta intent="preferences" />
      <h2 className="font-semibold">Notification preferences</h2>
      <Checkbox
        name="announcements"
        defaultChecked={current?.announcements ?? true}
        label="Announcements"
      />
      <Checkbox
        name="reminders"
        defaultChecked={current?.reminders ?? true}
        label="Lesson releases and upcoming deadlines"
      />
    </AdmissionForm>
  );
}
