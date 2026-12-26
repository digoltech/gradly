import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const query = await searchParams;
  return <StaffAssessments role="mentor" batchId={query.batch} />;
}
