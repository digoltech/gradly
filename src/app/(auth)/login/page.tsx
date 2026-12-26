import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";
import { safeAuthDestination } from "@/modules/auth/schemas";

export const metadata: Metadata = { title: "Sign in" };

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const query = await searchParams;
  const next = safeAuthDestination(query.next);
  const suffix =
    next === "/workspace" ? "" : `?next=${encodeURIComponent(next)}`;
  return (
    <>
      <PageHeader
        eyebrow="Welcome back"
        title="Sign in"
        description="Open your Gradmy account to continue."
      />
      <AccountForm mode="login" next={next} />
      <p className="auth-alt">
        New to Gradmy?{" "}
        <Link
          className="font-semibold text-primary hover:underline"
          href={`/register${suffix}`}
        >
          Create an account
        </Link>
      </p>
    </>
  );
}
