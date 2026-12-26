import { ClosureDetail } from "@/modules/closure/ui";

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
    <ClosureDetail
      role="mentor"
      area="performance"
      enrollmentId={route.id}
      previewKind={query.preview}
      documentId={query.document}
    />
  );
}
