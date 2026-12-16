"use client";

import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main id="main-content" className="mx-auto grid max-w-2xl justify-items-start gap-3 px-4 py-16">
    <h1 className="text-3xl font-bold">This page could not load</h1>
    <p className="text-muted-foreground">Try again in a moment.</p>
    <Button onClick={reset}>Try again</Button>
  </main>;
}
