import { ProjectIndex } from "@/modules/projects/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const query = await searchParams;
  return <ProjectIndex role="admin" batchId={query.batch} create />;
}
