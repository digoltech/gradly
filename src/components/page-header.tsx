import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "./breadcrumbs";

/**
 * Page title block. `context` renders as the kit's "Course / Batch" line;
 * `description` stays for explanatory copy. One primary action belongs in `actions`.
 */
export function PageHeader({
  title,
  description,
  context,
  breadcrumbs,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  context?: (string | null | undefined)[];
  breadcrumbs?: Crumb[];
  eyebrow?: string;
  actions?: ReactNode;
}) {
  const line = context?.filter(Boolean).join(" / ");
  return (
    <div className="grid gap-3">
      {breadcrumbs && <Breadcrumbs items={breadcrumbs} />}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 gap-1">
          {eyebrow && <p className="text-eyebrow text-primary">{eyebrow}</p>}
          <h1 className="text-page-title break-words">{title}</h1>
          {line && (
            <p className="text-sm text-muted-foreground sm:text-base">{line}</p>
          )}
          {description && (
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              {description}
            </p>
          )}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
