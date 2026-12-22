"use client";

import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, Users } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";

import {
  AuthAlert,
  AuthFlowShell,
  AuthFormCard,
} from "@/components/auth/auth-flow-shell";
import { Button } from "@/components/ui/button";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  CaptainFetchError,
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { AUTH_TEXT_LINK_GOLD_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { invalidateHouseholdFilter } from "@/lib/household/household-filter-query-shared";
import {
  householdInviteLoginHref,
  householdInviteSignUpHref,
} from "@/lib/household/household-invite-auth-shared";
import type { InviteRole } from "@/lib/household/roles-shared";
import { normalizeHouseholdRole } from "@/lib/household/roles-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type InvitePreview = {
  householdName: string;
  role: InviteRole;
  email: string;
  inviterName: string;
  expiresAt: string;
  expired: boolean;
};

export function HouseholdInviteScreen() {
  const auth = useAuthCopy();
  const invite = auth.householdInvite;
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const token = searchParams.get("token")?.trim() ?? "";

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [loading, setLoading] = useState(() => Boolean(token));
  const [accepting, setAccepting] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [householdName, setHouseholdName] = useState<string | null>(null);

  const loginHref = token
    ? householdInviteLoginHref({ token, email: preview?.email })
    : "/login";
  const signUpHref = token
    ? householdInviteSignUpHref({ token, email: preview?.email })
    : "/sign-up";

  useEffect(() => {
    if (!token) return;

    let cancelled = false;

    void (async () => {
      const result = await captainFetchResult<{
        preview?: InvitePreview;
      }>(`/api/household/invites/preview?token=${encodeURIComponent(token)}`);
      if (cancelled) return;

      if (!result.ok) {
        setError(result.error || invite.errors.notFound);
        setLoading(false);
        return;
      }

      if (!result.data?.preview) {
        setError(invite.errors.notFound);
        setLoading(false);
        return;
      }

      setPreview(result.data.preview);
      if (result.data.preview.expired) {
        setError(invite.errors.expired);
      }
      setLoading(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [token, invite.errors.expired, invite.errors.notFound]);

  async function switchToInvitedAccount(mode: "login" | "signup") {
    if (!token) return;
    const href = mode === "signup" ? signUpHref : loginHref;
    await withBusy(setSwitching, () => signOutCaptain({ callbackUrl: href }));
  }

  async function acceptInvite() {
    if (!token) return;
    setError(null);
    await withBusy(setAccepting, async () => {
      try {
        const data = await captainFetchJson<{
          householdName?: string;
        }>("/api/household/invites/accept", {
          method: "POST",
          body: JSON.stringify({ token }),
        });
        setAccepted(true);
        // The new household's members: every person filter re-reads.
        invalidateHouseholdFilter(queryClient);
        setHouseholdName(data.householdName ?? preview?.householdName ?? null);
      } catch (err) {
        setError(
          err instanceof CaptainFetchError && err.message.trim()
            ? err.message
            : invite.errors.acceptFailed,
        );
      }
    });
  }

  const signedInEmail = session?.user?.email?.trim().toLowerCase();
  const inviteEmail = preview?.email.trim().toLowerCase();
  const emailMismatch =
    status === "authenticated" &&
    inviteEmail &&
    signedInEmail &&
    signedInEmail !== inviteEmail;

  const displayError = !token ? invite.errors.missingToken : error;

  if (loading) {
    return (
      <AuthFlowShell>
        <div className="flex items-center justify-center py-16">
          <Loader2
            className="size-8 animate-spin text-[var(--captain-gold)]"
            aria-label={invite.loadingAria}
          />
        </div>
      </AuthFlowShell>
    );
  }

  return (
    <AuthFlowShell>
      <AuthFormCard>
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-[var(--captain-gold)]/12">
          {accepted ? (
            <CheckCircle2 className="size-6 text-emerald-500" aria-hidden />
          ) : (
            <Users className="size-6 text-[var(--captain-gold)]" aria-hidden />
          )}
        </div>

        <h2 className="font-[family-name:var(--font-captain-display)] text-xl font-semibold tracking-tight">
          {accepted ? invite.titleAccepted : invite.title}
        </h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {accepted
            ? invite.subtitleJoined(householdName ?? invite.householdFallback)
            : preview
              ? invite.subtitleInvited(
                  preview.inviterName,
                  preview.householdName,
                )
              : invite.subtitleReview}
        </p>

        {preview && !accepted ? (
          <dl className="mt-4 space-y-2 rounded-lg border border-border/60 bg-muted/15 px-3 py-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">{invite.roleLabel}</dt>
              <dd className="font-medium">
                {invite.roleLabelFor(normalizeHouseholdRole(preview.role))}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">
                {invite.inviteEmailLabel}
              </dt>
              <dd className="font-medium">{preview.email}</dd>
            </div>
          </dl>
        ) : null}

        {displayError ? (
          <div className="mt-4">
            <AuthAlert>{displayError}</AuthAlert>
          </div>
        ) : null}

        {emailMismatch && preview?.email ? (
          <div className="mt-4">
            <AuthAlert variant="info">
              {invite.emailMismatch(preview.email)}
            </AuthAlert>
          </div>
        ) : null}

        <div className="mt-6 space-y-3">
          {accepted ? (
            <Button
              variant="gold"
              className="captain-touch captain-bg-gold captain-bg-gold-hover h-11 w-full font-semibold captain-text-on-gold"
              render={<Link href="/bridge" />}
            >
              {invite.goToDashboard}
            </Button>
          ) : status === "unauthenticated" ? (
            <>
              <Button
                variant="gold"
                className="captain-touch captain-bg-gold captain-bg-gold-hover h-11 w-full font-semibold captain-text-on-gold"
                render={<Link href={loginHref} />}
              >
                {invite.signInToAccept}
              </Button>
              <p className="text-center text-sm leading-relaxed text-muted-foreground">
                {auth.login.newHere}{" "}
                <Link href={signUpHref} className={AUTH_TEXT_LINK_GOLD_CLASS}>
                  {invite.createAccount}
                </Link>
              </p>
            </>
          ) : emailMismatch ? (
            <>
              <Button
                variant="gold"
                className="captain-touch captain-bg-gold captain-bg-gold-hover h-11 w-full font-semibold captain-text-on-gold"
                disabled={switching}
                onClick={() => void switchToInvitedAccount("login")}
              >
                {switching ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    {invite.switchAccount}
                  </>
                ) : (
                  invite.switchAccount
                )}
              </Button>
              <p className="text-center text-sm leading-relaxed text-muted-foreground">
                {auth.login.newHere}{" "}
                <button
                  type="button"
                  className={AUTH_TEXT_LINK_GOLD_CLASS}
                  disabled={switching}
                  onClick={() => void switchToInvitedAccount("signup")}
                >
                  {invite.createAccount}
                </button>
              </p>
            </>
          ) : preview && !preview.expired ? (
            <Button
              variant="gold"
              className="captain-touch captain-bg-gold captain-bg-gold-hover h-11 w-full font-semibold captain-text-on-gold"
              disabled={accepting}
              onClick={() => void acceptInvite()}
            >
              {accepting ? invite.joining : invite.acceptInvite}
            </Button>
          ) : null}
        </div>
      </AuthFormCard>
    </AuthFlowShell>
  );
}
