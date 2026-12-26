import { ProjectIndex } from "@/modules/projects/workspace";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const query = await searchParams;
  return <ProjectIndex selected={query.enrollment} />;
}
