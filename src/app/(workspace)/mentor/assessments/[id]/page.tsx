import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const route = await params;
  return (
    <StaffAssessments role="mentor" area="detail" assessmentId={route.id} />
  );
}
