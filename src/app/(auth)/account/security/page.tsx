import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { SignOut } from "@/modules/auth/sign-out";
import { requireIdentity } from "@/modules/auth/server";

export const metadata: Metadata = { title: "Account security" };

export default async function Security() {
  await requireIdentity();
  return <>
    <PageHeader title="Account security" description="Use your verified email and password to sign in." />
    <div className="grid justify-items-start gap-4">
      <Button asChild variant="outline"><Link href="/workspace">Back to your workspace</Link></Button>
    </div>
    <SignOut />
  </>;
}
