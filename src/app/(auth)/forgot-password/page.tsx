import type { Metadata } from "next";
import { BackLink } from "@/components/back-link";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPassword() {
  return (
    <>
      <div className="grid gap-3">
        <BackLink href="/login">Back to sign in</BackLink>
        <PageHeader
          title="Reset your password"
          description="Enter the email address associated with your account and we will send a reset link."
        />
      </div>
      <AccountForm mode="forgot" />
    </>
  );
}
