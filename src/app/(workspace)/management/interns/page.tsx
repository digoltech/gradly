import { AdmissionReportPage } from "@/modules/admissions/report-ui";
import { requireWorkspace } from "@/modules/auth/server";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  await requireWorkspace("management");
  return (
    <AdmissionReportPage
      section="interns"
      query={await searchParams}
      management
    />
  );
}
