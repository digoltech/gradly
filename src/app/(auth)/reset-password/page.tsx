import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { AccountForm } from "@/modules/auth/account-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPassword({ searchParams }: { searchParams: Promise<{ token?: string; error?: string }> }) {
  const { token, error } = await searchParams;
  return <>
    <PageHeader title="Choose a new password" />
    {typeof token === "string" && token && !error ? <AccountForm mode="reset" token={token} /> : <>
      <p className="text-sm text-muted-foreground">This reset link is missing or expired.</p>
      <Button asChild><Link href="/forgot-password">Request a new link</Link></Button>
    </>}
  </>;
}
