import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const route = await params;
  return (
    <StaffAssessments role="admin" area="detail" assessmentId={route.id} />
  );
}
