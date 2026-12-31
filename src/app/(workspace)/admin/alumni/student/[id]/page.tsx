import { AlumniDocumentDesk } from "@/modules/closure/ui";

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const route = await params;
  const query = await searchParams;
  return (
    <AlumniDocumentDesk
      alumniId={route.id}
      previewKind={query.preview}
      documentId={query.document}
    />
  );
}
