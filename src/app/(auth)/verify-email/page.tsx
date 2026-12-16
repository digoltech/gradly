import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";
import { safeAuthDestination } from "@/modules/auth/schemas";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmail({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const query = await searchParams;
  return <>
    <PageHeader title="Verify your email" description="Enter your account email to request another verification link." />
    <AccountForm mode="verify" next={safeAuthDestination(query.next)} />
  </>;
}
