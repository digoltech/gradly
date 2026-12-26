import { ArrowLeftIcon } from "@phosphor-icons/react/dist/ssr/ArrowLeft";
import Link from "next/link";

/** Quiet "back to parent" link shown above a page header. */
export function BackLink({
  href,
  children,
}: {
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className="back-link">
      <ArrowLeftIcon size={16} aria-hidden="true" />
      {children}
    </Link>
  );
}
