import { ClosureIndex } from "@/modules/closure/ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return (
    <ClosureIndex
      role="mentor"
      area="performance"
      batchId={query.batch}
      courseId={query.course}
    />
  );
}
