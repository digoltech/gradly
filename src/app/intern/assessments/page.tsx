import { InternAssessments } from "@/modules/assessments/intern";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const query = await searchParams;
  return <InternAssessments selected={query.enrollment} />;
}
