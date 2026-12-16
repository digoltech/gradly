import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPassword() {
  return <>
    <PageHeader title="Reset your password" description="Enter the email address associated with your account." />
    <AccountForm mode="forgot" />
  </>;
}
