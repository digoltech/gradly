import { StaffAttendance } from "@/modules/daily/ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return (
    <StaffAttendance
      role="mentor"
      batchId={query.batch}
      date={query.date}
      query={query}
    />
  );
}
