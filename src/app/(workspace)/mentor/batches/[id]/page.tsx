import { BatchRoster } from "@/modules/admissions/enrollment-ui";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <BatchRoster batchId={(await params).id} role="mentor" />;
}
