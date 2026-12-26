import { OperationsReports } from "@/modules/closure/report-ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return (
    <OperationsReports
      role="management"
      path="/management/projects"
      defaultKind="projects"
      query={query}
    />
  );
}
