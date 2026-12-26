import { ReviewQueue } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<{
    batch?: string;
    assignment?: string;
    status?: string;
    after?: string;
    before?: string;
  }>;
  params: Promise<{ id: string }>;
}) {
  const query = await searchParams;
  const route = await params;
  return (
    <ReviewQueue
      role="mentor"
      batchId={query.batch}
      assignmentId={query.assignment}
      status={query.status}
      after={query.after}
      before={query.before}
      attemptId={route.id}
    />
  );
}
