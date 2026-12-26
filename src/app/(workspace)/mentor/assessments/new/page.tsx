import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string }>;
}) {
  const query = await searchParams;
  return <StaffAssessments role="mentor" area="new" batchId={query.batch} />;
}
