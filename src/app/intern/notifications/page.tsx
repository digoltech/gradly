import type { Metadata } from "next";
import { NotificationsPage } from "@/modules/notifications/inbox";

export const metadata: Metadata = { title: "Notifications" };

export default async function Notifications({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  return (
    <NotificationsPage
      path="/intern/notifications"
      query={await searchParams}
    />
  );
}
