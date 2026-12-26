import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheckIcon } from "@phosphor-icons/react/dist/ssr/ShieldCheck";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SignOut } from "@/modules/auth/sign-out";
import { requireIdentity } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Account security" };

export default async function Security() {
  const actor = await requireIdentity();
  return (
    <>
      <span className="auth-icon">
        <ShieldCheckIcon size={26} aria-hidden="true" />
      </span>
      <PageHeader
        title="Account security"
        description="Use your verified email and password to sign in."
      />
      <dl className="kv-list rounded-[var(--radius-control)] bg-muted px-4 text-sm">
        <div>
          <dt className="font-semibold">Email</dt>
          <dd className="break-all">{actor.email}</dd>
        </div>
        <div>
          <dt className="font-semibold">Password</dt>
          <dd>
            <Link
              className="font-semibold text-primary hover:underline"
              href="/forgot-password"
            >
              Send a reset link
            </Link>
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap items-start gap-2">
        <Button asChild variant="outline">
          <Link href="/workspace">Back to your workspace</Link>
        </Button>
        <SignOut />
      </div>
    </>
  );
}
