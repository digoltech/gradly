import { CurriculumEditor } from "@/modules/daily/curriculum-ui";

export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<{ version?: string; lesson?: string }>;
  params: Promise<{ id: string }>;
}) {
  const query = await searchParams;
  const route = await params;
  return (
    <CurriculumEditor
      role="mentor"
      target={route.id}
      versionId={query.version}
      lessonId={query.lesson}
    />
  );
}
