import Link from "next/link";
import { Brand } from "./brand";
import { ThemeToggle } from "./theme";
import { Button } from "./ui/button";

export function PublicHeader() {
  return (
    <header className="public-header">
      <div className="mx-auto flex min-h-18 max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-8">
        <Brand />
        <nav
          aria-label="Public navigation"
          className="flex max-w-full flex-wrap items-center gap-1 sm:gap-2"
        >
          <Link
            className="rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
            href="/programs"
          >
            Programs
          </Link>
          <Link
            className="rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-muted"
            href="/inquiry"
          >
            Inquiry
          </Link>
          <ThemeToggle />
          <Button asChild>
            <Link href="/login">Sign in</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
