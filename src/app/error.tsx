"use client";

import Link from "next/link";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main id="main-content" className="status-screen">
      <StatusScreen
        code="Oops"
        tone="orange"
        title="This page could not load"
        description="Something went wrong on our side. Try again in a moment."
        actions={
          <>
            <Button onClick={reset}>Try again</Button>
            <Button asChild variant="outline">
              <Link href="/">Go to Gradmy</Link>
            </Button>
          </>
        }
      />
    </main>
  );
}
