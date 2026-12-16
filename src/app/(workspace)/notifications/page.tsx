import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { WorkspaceReportTable } from "@/components/workspace-report-table";
import { Button } from "@/components/ui/button";
import { requireIdentity } from "@/modules/auth/server";
import { NotificationSettings } from "@/modules/closure/announcement-ui";
import { markAllRead,markRead } from "@/modules/notifications/actions";

export const metadata: Metadata = { title: "Notifications" };

export default async function Notifications({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const identity = await requireIdentity();
  return <>
    <PageHeader title="Notifications" description="Updates sent to your Gradly account." />
    <form action={markAllRead}><Button variant="outline" type="submit">Mark all as read</Button></form>
    <NotificationSettings/>
    <WorkspaceReportTable kind="notifications" actorId={identity.id} path="/notifications" query={await searchParams}
      empty="You’re all caught up." renderActions={item => item.cells.status === "Unread" ? <form action={markRead}>
        <input type="hidden" name="id" value={item.id} />
        <Button type="submit" variant="outline" className="whitespace-nowrap">Mark as read</Button>
      </form> : null} />
  </>;
}
