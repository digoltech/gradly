import { Announcements } from "@/modules/closure/announcement-ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return <Announcements role="mentor" scope={query.scope} />;
}
