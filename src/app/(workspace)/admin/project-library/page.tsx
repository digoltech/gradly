import { ProjectLibrary } from "@/modules/projects/library";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    difficulty?: string;
    category?: string;
  }>;
}) {
  const query = await searchParams;
  return (
    <ProjectLibrary
      search={query.search}
      difficulty={query.difficulty}
      category={query.category}
    />
  );
}
