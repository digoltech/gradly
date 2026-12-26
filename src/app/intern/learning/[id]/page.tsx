import { LearningPage } from "@/modules/daily/ui";

export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<{ enrollment?: string }>;
  params: Promise<{ id: string }>;
}) {
  const query = await searchParams;
  const route = await params;
  return <LearningPage selected={query.enrollment} lessonId={route.id} />;
}
