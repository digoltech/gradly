import { ReviewQueue } from "@/modules/daily/assignment-ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    batch?: string;
    assignment?: string;
    status?: string;
    after?: string;
    before?: string;
  }>;
}) {
  const query = await searchParams;
  return (
    <ReviewQueue
      role="mentor"
      batchId={query.batch}
      assignmentId={query.assignment}
      status={query.status}
      after={query.after}
      before={query.before}
    />
  );
}
