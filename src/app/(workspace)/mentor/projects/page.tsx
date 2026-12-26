import { ProjectIndex } from "@/modules/projects/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string; status?: string; issue?: string }>;
}) {
  const query = await searchParams;
  return (
    <ProjectIndex
      role="mentor"
      batchId={query.batch}
      status={query.status}
      issue={query.issue}
    />
  );
}
