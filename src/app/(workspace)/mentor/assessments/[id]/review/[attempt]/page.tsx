import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  params,
}: {
  params: Promise<{ id: string; attempt: string }>;
}) {
  const route = await params;
  return (
    <StaffAssessments
      role="mentor"
      area="review"
      assessmentId={route.id}
      reviewId={route.attempt}
    />
  );
}
