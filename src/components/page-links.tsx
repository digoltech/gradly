import Link from "next/link";
import { Button } from "./ui/button";

export function PageLinks({
  path,
  page,
  hasNext,
  query,
  filters,
}: {
  path: string;
  page: number;
  hasNext: boolean;
  query?: string;
  filters?: string;
}) {
  if (page === 1 && !hasNext) return null;
  const href = (number: number) => {
    const params = new URLSearchParams(filters);
    params.set("page", String(number));
    if (query) params.set("q", query);
    return `${path}?${params}`;
  };
  return (
    <nav className="flex flex-wrap items-center gap-2" aria-label="Pagination">
      {page > 1 ? (
        <Button asChild variant="outline">
          <Link href={href(page - 1)}>Previous</Link>
        </Button>
      ) : null}
      <span className="px-2 text-sm text-muted-foreground">Page {page}</span>
      {hasNext ? (
        <Button asChild variant="outline">
          <Link href={href(page + 1)}>Next</Link>
        </Button>
      ) : null}
    </nav>
  );
}
