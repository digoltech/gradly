import type { ReactNode } from "react";
import { cn } from "@/lib/classes";

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  headingLevel = 2,
  id,
}: {
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
  id?: string;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section
      className={cn("section-card", className)}
      aria-labelledby={title && id ? id : undefined}
    >
      {(title || action) && (
        <div className="section-card-header">
          <div className="grid min-w-0 gap-1">
            {title && (
              <Heading id={id} className="text-lg font-semibold">
                {title}
              </Heading>
            )}
            {description && (
              <p className="text-sm text-muted-foreground">{description}</p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
