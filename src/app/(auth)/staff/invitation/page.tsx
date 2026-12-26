import Link from "next/link";
import { EnvelopeOpenIcon } from "@phosphor-icons/react/dist/ssr/EnvelopeOpen";
import { WarningCircleIcon } from "@phosphor-icons/react/dist/ssr/WarningCircle";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { getDb } from "@/db";
import { getIdentity } from "@/modules/auth/server";
import { invitationPath, invitationTokenSchema } from "@/modules/auth/schemas";
import { roleTitles } from "@/modules/auth/roles";
import { SignOut } from "@/modules/auth/sign-out";
import { AcceptInvitationForm } from "@/modules/staff/forms";
import { findInvitation } from "@/modules/staff/service";

export default async function Invitation({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const query = await searchParams;
  const token = invitationTokenSchema.safeParse(query.token);
  if (!token.success)
    return (
      <>
        <span className="auth-icon" data-tone="orange">
          <WarningCircleIcon size={26} aria-hidden="true" />
        </span>
        <PageHeader
          title="Invitation unavailable"
          description="Request a new invitation from your Gradmy admin."
        />
      </>
    );

  const identity = await getIdentity();
  const next = encodeURIComponent(invitationPath(token.data));
  if (!identity?.emailVerified)
    return (
      <>
        <span className="auth-icon">
          <EnvelopeOpenIcon size={26} aria-hidden="true" />
        </span>
        <PageHeader
          title="Join Gradmy staff"
          description="Use the email address that received your invitation."
        />
        <div className="flex flex-wrap gap-3">
          <Button asChild>
            <Link href={`/login?next=${next}`}>Sign in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/register?next=${next}`}>Create an account</Link>
          </Button>
        </div>
      </>
    );

  const invitation = await findInvitation(getDb(), token.data, identity.email);
  if (!invitation)
    return (
      <>
        <span className="auth-icon" data-tone="orange">
          <WarningCircleIcon size={26} aria-hidden="true" />
        </span>
        <PageHeader
          title="Invitation unavailable"
          description="Sign in with the invited email address or request a new link from your Gradmy admin."
        />
        <SignOut />
      </>
    );

  return (
    <>
      <span className="auth-icon">
        <EnvelopeOpenIcon size={26} aria-hidden="true" />
      </span>
      <PageHeader
        title="Join Gradmy staff"
        description={`Accept the invitation to the ${roleTitles[invitation.role]} workspace.`}
      />
      <AcceptInvitationForm token={token.data} />
    </>
  );
}
