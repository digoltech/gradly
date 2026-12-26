import { AdminDetail } from "@/modules/admissions/admin-ui";
export default async function Page({
  params,
}: {
  params: Promise<{ section: string; item: string }>;
}) {
  const { section, item } = await params;
  return <AdminDetail section={section} item={item} />;
}
