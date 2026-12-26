import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/classes";
import { ProgressBar } from "./progress-bar";

export type SignatureTone = "blue" | "orange" | "carbon" | "lime";
type IconType = React.ComponentType<{
  size?: number;
  weight?: "regular" | "duotone";
  "aria-hidden"?: boolean | "true";
  className?: string;
}>;

/** The CTA style that keeps contrast on each brand surface (ui_guidelines §2). */
const actionStyle: Record<SignatureTone, string> = {
  blue: "lime",
  orange: "carbon",
  lime: "carbon",
  carbon: "link",
};

export function SignatureCard({
  tone,
  eyebrow,
  icon: Icon,
  value,
  title,
  meta,
  progress,
  action,
  children,
  className,
  headingLevel = 2,
}: {
  tone: SignatureTone;
  eyebrow: string;
  icon?: IconType;
  value?: ReactNode;
  title?: ReactNode;
  meta?: ReactNode;
  progress?: { value: number; max: number; label: string };
  action?: { href: string; label: string };
  children?: ReactNode;
  className?: string;
  headingLevel?: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <section data-tone={tone} className={cn("signature-card", className)}>
      <div className="flex items-start justify-between gap-3">
        <Heading className="text-eyebrow">{eyebrow}</Heading>
        {Icon && <Icon size={22} aria-hidden="true" className="shrink-0" />}
      </div>
      {value !== undefined && <p className="signature-value">{value}</p>}
      {title && <p className="signature-title">{title}</p>}
      {meta && <p className="signature-meta">{meta}</p>}
      {progress && <ProgressBar {...progress} />}
      {children}
      {action && (
        <div className="mt-auto pt-2">
          <Link
            href={action.href}
            className="signature-action"
            data-style={actionStyle[tone]}
          >
            {action.label}
            {tone === "carbon" && <span aria-hidden="true">›</span>}
          </Link>
        </div>
      )}
    </section>
  );
}
