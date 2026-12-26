import { LearningPage } from "@/modules/daily/ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const query = await searchParams;
  return <LearningPage selected={query.enrollment} />;
}
