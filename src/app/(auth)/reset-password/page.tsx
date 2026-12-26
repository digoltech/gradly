import type { Metadata } from "next";
import Link from "next/link";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { AccountForm } from "@/modules/auth/account-form";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPassword({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>;
}) {
  const { token, error } = await searchParams;
  const valid = typeof token === "string" && token && !error;
  return (
    <>
      {!valid && (
        <span className="auth-icon" data-tone="orange">
          <WarningCircleIcon size={26} aria-hidden="true" />
        </span>
      )}
      <PageHeader
        title="Choose a new password"
        description={
          valid
            ? "Pick a password you have not used on Gradmy before."
            : "This reset link is missing or expired."
        }
      />
      {valid ? (
        <AccountForm mode="reset" token={token} />
      ) : (
        <div>
          <Button asChild>
            <Link href="/forgot-password">Request a new link</Link>
          </Button>
        </div>
      )}
    </>
  );
}
