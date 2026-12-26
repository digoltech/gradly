import type { Metadata } from "next";
import { EnvelopeSimpleIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeSimple";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";
import { safeAuthDestination } from "@/modules/auth/schemas";

export const metadata: Metadata = { title: "Verify your email" };

export default async function VerifyEmail({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const query = await searchParams;
  return (
    <>
      <span className="auth-icon">
        <EnvelopeSimpleIcon size={26} aria-hidden="true" />
      </span>
      <PageHeader
        title="Verify your email"
        description="Enter your account email to request another verification link."
      />
      <AccountForm mode="verify" next={safeAuthDestination(query.next)} />
    </>
  );
}
