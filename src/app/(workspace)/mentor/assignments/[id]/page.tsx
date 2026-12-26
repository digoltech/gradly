import { AssignmentStaff } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<{ batch?: string }>;
  params: Promise<{ id: string }>;
}) {
  const query = await searchParams;
  const route = await params;
  return (
    <AssignmentStaff
      role="mentor"
      batchId={query.batch}
      assignmentId={route.id}
    />
  );
}
