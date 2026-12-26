"use client";

import Link from "next/link";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

/** In-shell error: keeps the navigation so people can move on without a full reload. */
export function WorkspaceError({
  reset,
  home,
}: {
  reset: () => void;
  home: string;
}) {
  return (
    <div className="grid min-h-[60dvh] place-items-center" role="alert">
      <StatusScreen
        code="Oops"
        tone="orange"
        headingLevel={1}
        title="This page could not load"
        description="Something went wrong on our side. Try again in a moment, or go back to your overview."
        actions={
          <>
            <Button onClick={reset}>Try again</Button>
            <Button asChild variant="outline">
              <Link href={home}>Back to overview</Link>
            </Button>
          </>
        }
      />
    </div>
  );
}

/** In-shell 404 for records that no longer exist or are outside your scope. */
export function WorkspaceNotFound({ home }: { home: string }) {
  return (
    <div className="grid min-h-[60dvh] place-items-center">
      <StatusScreen
        code="404"
        title="We couldn't find that"
        description="It may have been moved or removed, or it isn't shared with your account."
        actions={
          <Button asChild>
            <Link href={home}>Back to overview</Link>
          </Button>
        }
      />
    </div>
  );
}
