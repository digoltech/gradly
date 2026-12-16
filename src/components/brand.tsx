import Image from "next/image";
import Link from "next/link";

export function Brand({ href = "/", compact = false }: { href?: string; compact?: boolean }) {
  return (
    <Link href={href} aria-label="Gradly home" className="inline-flex shrink-0 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      {compact ? <Image src="/brand/logo-mark.svg" priority alt="" width={34} height={34} /> : <>
        <Image src="/brand/logo-primary.svg" alt="" width={140} height={40} priority className="h-auto dark:hidden" />
        <Image src="/brand/logo-dark.svg" alt="" width={140} height={40} priority className="hidden h-auto dark:block" />
      </>}
    </Link>
  );
}
