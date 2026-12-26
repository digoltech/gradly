import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return <><PublicHeader /><main id="main-content" className="mx-auto grid max-w-2xl justify-items-start gap-3 px-4 py-16">
    <h1 className="text-3xl font-bold">Page unavailable</h1>
    <p className="text-muted-foreground">Check the address or return to Gradmy.</p>
    <Button asChild><Link href="/">Go to Gradmy</Link></Button>
  </main></>;
}
