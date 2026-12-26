import { AttendancePage } from "@/modules/daily/ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  const query = await searchParams;
  return (
    <AttendancePage selected={query.enrollment} requestKind="correction" />
  );
}
