import { ProjectDetail } from "@/modules/projects/workspace";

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
    <ProjectDetail
      selected={query.enrollment}
      projectId={route.id}
      area="submissions"
    />
  );
}
