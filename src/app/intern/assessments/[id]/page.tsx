import { InternAssessments } from "@/modules/assessments/intern";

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
    <InternAssessments selected={query.enrollment} allocationId={route.id} />
  );
}
