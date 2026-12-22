"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { OpsAuthScreen } from "@/components/ops/ops-auth-screen";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import {
  OPS_AUTH_CARD_CLASS,
  OPS_AUTH_CARD_CONTENT_CLASS,
  OPS_AUTH_CARD_HEADER_CLASS,
  OPS_AUTH_DESCRIPTION_CLASS,
  OPS_AUTH_EXIT_LINK_CLASS,
  OPS_AUTH_PRIMARY_CLASS,
  OPS_AUTH_TITLE_CLASS,
} from "@/lib/ops/ops-auth-ui-shared";
import { safeOpsCallbackPath } from "@/lib/ops/staff-mfa-session-shared";
import { cn } from "@/lib/utils";

export function OpsStaffLoginScreen() {
  const searchParams = useSearchParams();
  const callbackUrl = safeOpsCallbackPath(
    searchParams.get("callbackUrl") ?? "/ops",
  );
  const loginHref = `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`;

  return (
    <OpsAuthScreen>
      <Card className={OPS_AUTH_CARD_CLASS}>
        <CardHeader className={OPS_AUTH_CARD_HEADER_CLASS}>
          <h1 className={OPS_AUTH_TITLE_CLASS}>Staff sign-in</h1>
          <CardDescription className={OPS_AUTH_DESCRIPTION_CLASS}>
            Operator console access. Use your existing captain account
            (email/password or magic link)
          </CardDescription>
        </CardHeader>
        <CardContent className={OPS_AUTH_CARD_CONTENT_CLASS}>
          <Link
            href={loginHref}
            className={cn(
              buttonVariants({ variant: "default" }),
              OPS_AUTH_PRIMARY_CLASS,
            )}
          >
            Continue to sign in
          </Link>

          <p className="captain-type-meta leading-relaxed text-[var(--ops-muted)]">
            Ops access requires a row in{" "}
            <code className="font-mono text-[0.8125rem]">staff_roles</code> or
            your user UUID in{" "}
            <code className="font-mono text-[0.8125rem]">ADMIN_USER_IDS</code>
          </p>

          <p className="text-center">
            <Link href="/login" className={OPS_AUTH_EXIT_LINK_CLASS}>
              Customer login
            </Link>
          </p>
        </CardContent>
      </Card>
    </OpsAuthScreen>
  );
}
