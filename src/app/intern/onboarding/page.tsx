import { InternArea } from "@/modules/admissions/enrollment-ui";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ enrollment?: string }>;
}) {
  return (
    <InternArea area="onboarding" selected={(await searchParams).enrollment} />
  );
}
