"use client";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import { AUTH_TEXT_LINK_GOLD_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { earlyAccessRequestHref } from "@/lib/captain/core/early-access-shared";
import { cn } from "@/lib/utils";

type AuthInviteOnlyCalloutProps = {
  className?: string;
};

/** Calm invite-only note — conversion path when registration is closed. */
export function AuthInviteOnlyCallout({
  className,
}: AuthInviteOnlyCalloutProps) {
  const auth = useAuthCopy();

  return (
    <p
      className={cn(
        "rounded-lg border border-border/60 bg-muted/20 px-3.5 py-3 text-sm leading-relaxed text-muted-foreground",
        className,
      )}
      role="status"
    >
      {auth.inviteOnly.line}{" "}
      <a href={earlyAccessRequestHref()} className={AUTH_TEXT_LINK_GOLD_CLASS}>
        {auth.inviteOnly.cta}
      </a>
    </p>
  );
}
