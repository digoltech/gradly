import Link from "next/link";
import { LockKeyIcon } from "@phosphor-icons/react/dist/ssr/LockKey";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

export default function AccessDenied() {
  return (
    <>
      <span className="auth-icon" data-tone="orange">
        <LockKeyIcon size={26} aria-hidden="true" />
      </span>
      <PageHeader
        title="Access required"
        description="This page belongs to a different workspace. Open the workspace assigned to your Gradmy account."
      />
      <div className="flex flex-wrap gap-2">
        <Button asChild>
          <Link href="/workspace">Go to my workspace</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/">Gradmy home</Link>
        </Button>
      </div>
    </>
  );
}
