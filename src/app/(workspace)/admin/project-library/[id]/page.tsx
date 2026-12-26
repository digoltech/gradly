import { ProjectLibrary } from "@/modules/projects/library";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const route = await params;
  return <ProjectLibrary templateId={route.id} />;
}
