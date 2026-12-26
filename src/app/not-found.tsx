import Link from "next/link";
import { PublicHeader } from "@/components/public-header";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <>
      <PublicHeader />
      <main id="main-content" className="status-screen">
        <StatusScreen
          code="404"
          title="Page unavailable"
          description="Check the address, or head back to Gradmy and pick up from there."
          actions={
            <>
              <Button asChild>
                <Link href="/">Go to Gradmy</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/programs">Browse programs</Link>
              </Button>
            </>
          }
        />
      </main>
    </>
  );
}
