import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { AccountForm } from "@/modules/auth/account-form";
import { safeAuthDestination } from "@/modules/auth/schemas";

export const metadata: Metadata = { title: "Create an account" };

export default async function Register({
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
        eyebrow="Get started"
        title="Create an account"
        description="Use an email address you can access to verify your Gradmy account."
      />
      <AccountForm mode="register" next={next} />
      <p className="auth-alt">
        Already have an account?{" "}
        <Link
          className="font-semibold text-primary hover:underline"
          href={`/login${suffix}`}
        >
          Sign in
        </Link>
      </p>
    </>
  );
}
