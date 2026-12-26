import { DocumentTemplateEditor } from "@/modules/closure/ui";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  return <DocumentTemplateEditor kind={query.kind} />;
}
