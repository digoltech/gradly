import { StaffAssessments } from "@/modules/assessments/staff";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ batch?: string; question?: string }>;
}) {
  const query = await searchParams;
  return (
    <StaffAssessments
      role="admin"
      area="questions"
      batchId={query.batch}
      questionId={query.question}
    />
  );
}
