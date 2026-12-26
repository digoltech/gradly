import { notFound } from "next/navigation";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/db";
import {
  announcementAttachments,
  announcementRecipients,
  announcements,
} from "@/db/schema";
import { id } from "@/modules/admissions/rules";
import { requireIdentity } from "@/modules/auth/server";
import { TaskDownload } from "@/modules/daily/task-file";
import { PageHeader } from "@/components/page-header";
import { Panel, SafeMarkdown } from "@/modules/daily/ui";
import { BackLink } from "@/components/back-link";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const actor = await requireIdentity(),
    route = await params;
  if (!id.safeParse(route.id).success) notFound();
  const db = getDb();
  const [entry] = await db
    .select({ title: announcements.title, body: announcements.body })
    .from(announcementRecipients)
    .innerJoin(
      announcements,
      eq(announcements.id, announcementRecipients.announcementId),
    )
    .where(
      and(
        eq(announcements.id, route.id),
        eq(announcementRecipients.userId, actor.id),
        isNotNull(announcements.publishedAt),
        isNull(announcements.archivedAt),
      ),
    );
  if (!entry) notFound();
  const files = await db
    .select({
      id: announcementAttachments.id,
      name: announcementAttachments.fileName,
    })
    .from(announcementAttachments)
    .where(
      and(
        eq(announcementAttachments.announcementId, route.id),
        eq(announcementAttachments.status, "clean"),
      ),
    );
  return (
    <>
      <BackLink href="/notifications">Notifications</BackLink>
      <PageHeader title={entry.title} />
      <Panel>
        <SafeMarkdown body={entry.body} />
        {files.map((file) => (
          <TaskDownload
            key={file.id}
            announcementFileId={file.id}
            label={"Download " + file.name}
          />
        ))}
      </Panel>
    </>
  );
}
