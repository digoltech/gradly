import { InternAssignments } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<{ enrollment?: string }>;
  params: Promise<{ id: string }>;
}) {
  const query = await searchParams;
  const route = await params;
  return (
    <InternAssignments selected={query.enrollment} allocationId={route.id} />
  );
}
