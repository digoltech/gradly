import Link from "next/link";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme";
import { Button } from "./ui/button";

export function PublicHeader() {
  return (
    <header className="border-b border-border bg-background">
      <div className="mx-auto flex min-h-18 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-8">
        <Brand />
        <nav aria-label="Public navigation" className="flex max-w-full flex-wrap items-center gap-1 sm:gap-2">
          <Link className="rounded-lg px-2 py-2 text-sm font-medium" href="/programs">Programs</Link>
          <Link className="rounded-lg px-2 py-2 text-sm font-medium" href="/inquiry">Inquiry</Link>
          <ThemeToggle />
          <Button asChild variant="outline"><Link href="/login">Sign in</Link></Button>
        </nav>
      </div>
    </header>
  );
}
