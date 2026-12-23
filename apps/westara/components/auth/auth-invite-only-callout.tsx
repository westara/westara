"use client";

import { AuthStageNote } from "@/components/auth/auth-stage";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { earlyAccessRequestHref } from "@/lib/captain/core/early-access-shared";

/** Registration is closed: say so once, with a way to ask for access. */
export function AuthInviteOnlyCallout() {
  const auth = useAuthCopy();
  return (
    <AuthStageNote>
      {auth.inviteOnly.line}{" "}
      <a
        href={earlyAccessRequestHref()}
        className="auth-link auth-link--inline"
      >
        {auth.inviteOnly.cta}
      </a>
    </AuthStageNote>
  );
}
