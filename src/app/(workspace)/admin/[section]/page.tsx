import { AdminIndex } from "@/modules/admissions/admin-ui";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const [{ section }, query] = await Promise.all([params, searchParams]);
  return <AdminIndex section={section} query={query} />;
}
