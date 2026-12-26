import { InternAssignments } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const query = await searchParams;
  return <InternAssignments selected={query.enrollment} />;
}
