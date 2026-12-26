import { AssignmentStaff } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const query = await searchParams;
  return <AssignmentStaff role="mentor" batchId={query.batch} />;
}
