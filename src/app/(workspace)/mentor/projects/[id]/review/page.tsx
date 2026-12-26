import { ProjectDetail } from "@/modules/projects/workspace";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const route = await params;
  return <ProjectDetail role="mentor" projectId={route.id} area="review" />;
}
