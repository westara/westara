"use client";

import { Check, CheckCircle2, Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthConversionProductPanel } from "@/components/auth/auth-conversion-product-panel";
import { AuthAlert } from "@/components/auth/auth-flow-shell";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { ContractActionInlineLinks } from "@/components/legal/contract-action-links";
import { Button } from "@/components/ui/button";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import { appendCallbackQuery } from "@/lib/auth/auth-callback-shared";
import {
  buildLoginAfterVerifyPath,
  buildVerifyEmailPath,
  isSafeDevVerifyPath,
  matchesEmailVerifiedAck,
  normalizeAuthEmailParam,
  readDevVerifyPathFromStorage,
  writeDevVerifyPathToStorage,
  writeEmailVerifiedAck,
} from "@/lib/auth/email-verification-shared";
import { AUTH_TEXT_LINK_GOLD_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type VerifyEmailScreenProps = {
  showSignUp?: boolean;
  privacyHref?: string;
  siteHomeHref?: string;
  /** Server-parsed email from the query string (avoids a hydrate flash). */
  initialEmail?: string;
};

type VerifyStatus = "pending" | "verifying" | "verified" | "error";

function markVerifiedLocally(email: string): void {
  writeEmailVerifiedAck(email);
  writeDevVerifyPathToStorage(null);
}

export function VerifyEmailScreen({
  showSignUp = true,
  privacyHref,
  siteHomeHref,
  initialEmail = "",
}: VerifyEmailScreenProps) {
  const auth = useAuthCopy();
  const verify = auth.verifyEmail;
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = normalizeAuthEmailParam(
    searchParams.get("email") ?? initialEmail,
  );
  const tokenFromUrl = searchParams.get("token")?.trim() ?? "";
  const callbackUrl = searchParams.get("callbackUrl");

  const [status, setStatus] = useState<VerifyStatus>(() => {
    if (email && matchesEmailVerifiedAck(email)) return "verified";
    return "pending";
  });
  const [message, setMessage] = useState<string | null>(null);
  const [messageVariant, setMessageVariant] = useState<"error" | "info">(
    "info",
  );
  const [resending, setResending] = useState(false);
  // sessionStorage is client-only. Keep the first render identical on server
  // and client; the mount effect below hydrates the local-dev confirm shortcut.
  const [devVerifyPath, setDevVerifyPath] = useState<string | null>(null);

  const legal = useMarketingLegalHrefs();
  const privacyLink = privacyHref ?? legal.privacyHref;
  const loginHref = appendCallbackQuery(
    status === "verified"
      ? buildLoginAfterVerifyPath(email)
      : email
        ? `/login?email=${encodeURIComponent(email)}`
        : "/login",
    callbackUrl,
  );

  useEffect(() => {
    trackAuthConversionEvent("auth.verify.view", {
      surface: "verify-email",
    });
  }, []);

  // sessionStorage is client-only. SSR useState stays null — hydrate after mount
  // so the local-dev confirm shortcut appears after sign-up → router.push.
  // Deferred setState: react-hooks/set-state-in-effect (same pattern as PWA/flash).
  useEffect(() => {
    if (status === "verified") return;
    const stored = readDevVerifyPathFromStorage();
    if (!stored) return;
    queueMicrotask(() => setDevVerifyPath(stored));
  }, [status]);

  // Same-tab revisit: after confirm, a pending URL (?email= only) should still
  // show verified. sessionStorage is client-only — promote after mount so SSR
  // and hydrate stay aligned (brief pending → verified is fine).
  useEffect(() => {
    if (status !== "pending" || !email) return;
    if (!matchesEmailVerifiedAck(email)) return;
    queueMicrotask(() => setStatus("verified"));
  }, [status, email]);

  async function confirmEmail() {
    if (!email || !tokenFromUrl || status === "verifying") return;
    setMessage(null);
    setStatus("verifying");
    const res = await fetch("/api/auth/verify-email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, token: tokenFromUrl }),
    });
    if (!res.ok) {
      await res.json().catch(() => null);
      setStatus("error");
      setMessageVariant("error");
      setMessage(verify.verificationFailed);
      return;
    }
    await res.json().catch(() => null);
    markVerifiedLocally(email);
    setStatus("verified");
    setMessage(null);
  }

  async function resend() {
    if (!email) return;
    setMessage(null);
    await withBusy(setResending, async () => {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });

      if (!res.ok) {
        await res.json().catch(() => null);
        setMessageVariant("error");
        setMessage(verify.resendFailed);
        return;
      }
      const body = (await res.json().catch(() => null)) as {
        devVerifyPath?: unknown;
      } | null;
      const candidate =
        typeof body?.devVerifyPath === "string" ? body.devVerifyPath : null;
      const nextDevPath = isSafeDevVerifyPath(candidate) ? candidate : null;
      writeDevVerifyPathToStorage(nextDevPath);
      setDevVerifyPath(nextDevPath);

      setStatus("pending");
      setMessageVariant("info");
      setMessage(verify.emailSent);

      const pendingPath = appendCallbackQuery(
        buildVerifyEmailPath(email),
        callbackUrl,
      );
      router.replace(pendingPath);
    });
  }

  const isVerified = status === "verified";
  const isVerifying = status === "verifying";
  const isError = status === "error";
  const hasEmail = Boolean(email);
  /** Deep-link without ?email= (or token-only broken link). */
  const missingEmail = !hasEmail && !isVerified;
  const showResend = !isVerified && hasEmail;
  const showDevConfirm =
    Boolean(devVerifyPath) && !isVerified && !isVerifying && hasEmail;

  const headline = isVerified
    ? verify.titleVerified
    : missingEmail
      ? verify.titlePending
      : verify.headline;
  const subtitle = isVerified
    ? verify.subtitleVerified
    : isVerifying
      ? verify.verifying
      : missingEmail
        ? verify.missingEmail
        : verify.subtitlePending;

  /** Step 1 done when link already confirmed; step 0 current while waiting. */
  const completedThrough = isVerified ? 0 : -1;

  return (
    <AuthMarketingPageShell
      activePage="verify"
      showSignUp={showSignUp}
      mutedBackground
      siteHomeHref={siteHomeHref}
    >
      <div className="auth-conversion marketing-hero-enter">
        <AuthConversionProductPanel variant="sign-up" />

        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">
            <AuthConversionFormHeader
              title={headline}
              subtitle={subtitle}
              subtitleClassName="max-w-[22rem]"
              lead={
                <div
                  className={cn(
                    "mx-auto flex size-11 items-center justify-center rounded-full",
                    isVerified
                      ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                      : "bg-[var(--captain-gold)]/12 text-[var(--captain-gold)]",
                  )}
                  aria-hidden
                >
                  {isVerified ? (
                    <CheckCircle2 className="size-5" />
                  ) : isVerifying ? (
                    <Loader2 className="size-5 animate-spin" />
                  ) : (
                    <Mail className="size-5" />
                  )}
                </div>
              }
            />

            <div className="auth-conversion-card">
              {hasEmail ? (
                <div className="rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-center sm:text-left">
                  <p className="captain-type-label text-muted-foreground/85">
                    {auth.form.accountLabel}
                  </p>
                  <p className="mt-0.5 break-all text-sm font-medium text-foreground">
                    {email}
                  </p>
                </div>
              ) : missingEmail ? (
                <div className="rounded-xl border border-border/60 bg-muted/20 px-3.5 py-2.5 text-center sm:text-left">
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {verify.missingEmailHint}
                  </p>
                </div>
              ) : null}

              {!isError && !missingEmail ? (
                <div className="mt-5">
                  <p className="captain-type-label mb-2.5 text-muted-foreground/85">
                    {verify.stepsLabel}
                  </p>
                  <ol className="space-y-2.5">
                    {verify.steps.map((step, index) => {
                      const done = index <= completedThrough;
                      const current =
                        !isVerified &&
                        !isVerifying &&
                        index === 0 &&
                        status === "pending";
                      return (
                        <li
                          key={step}
                          className="flex items-center gap-2.5 text-sm leading-snug"
                        >
                          <span
                            className={cn(
                              "flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums",
                              done
                                ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                                : current
                                  ? "bg-[var(--captain-gold)]/15 text-[var(--captain-gold-dim)] ring-1 ring-[var(--captain-gold)]/30"
                                  : "bg-muted/50 text-muted-foreground",
                            )}
                            aria-hidden
                          >
                            {done ? (
                              <Check className="size-3 stroke-[2.5]" />
                            ) : (
                              index + 1
                            )}
                          </span>
                          <span
                            className={cn(
                              "min-w-0",
                              done
                                ? "text-muted-foreground/80"
                                : current
                                  ? "font-medium text-foreground"
                                  : "text-muted-foreground",
                            )}
                          >
                            {step}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ) : null}

              {message && (isError || status === "pending") ? (
                <div className="mt-4">
                  <AuthAlert
                    variant={
                      isError || messageVariant === "error" ? "error" : "info"
                    }
                  >
                    {message}
                  </AuthAlert>
                </div>
              ) : null}

              <div className="mt-6 space-y-3">
                {isVerified ? (
                  <Button
                    className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                    render={<Link href={loginHref} />}
                  >
                    {verify.continueSignIn}
                  </Button>
                ) : null}

                {!isVerified && !isError && tokenFromUrl && hasEmail ? (
                  <Button
                    type="button"
                    className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                    disabled={isVerifying}
                    onClick={() => void confirmEmail()}
                  >
                    {isVerifying ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        {verify.verifying}
                      </>
                    ) : (
                      verify.confirmCta
                    )}
                  </Button>
                ) : null}

                {showDevConfirm && devVerifyPath ? (
                  <div className="space-y-2 rounded-xl border border-dashed border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/5 px-3.5 py-3">
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      Local dev: confirmation emails point at{" "}
                      <code className="text-[0.7rem]">localhost</code>, which
                      phones and many mail apps cannot open. Use this shortcut
                      on this machine.
                    </p>
                    <Button
                      className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                      render={
                        <Link
                          href={appendCallbackQuery(devVerifyPath, callbackUrl)}
                          prefetch={false}
                        />
                      }
                    >
                      Confirm email (local dev)
                    </Button>
                  </div>
                ) : null}

                {missingEmail ? (
                  <Button
                    className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                    render={<Link href={loginHref} />}
                  >
                    {verify.backSignIn}
                  </Button>
                ) : null}

                {showResend && isError ? (
                  <>
                    <p className="captain-type-meta text-center text-muted-foreground/85">
                      {verify.inboxHint}
                    </p>
                    <Button
                      type="button"
                      className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                      disabled={resending || isVerifying}
                      onClick={() => void resend()}
                    >
                      {resending ? (
                        <>
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden
                          />
                          {auth.login.sending}
                        </>
                      ) : (
                        verify.resend
                      )}
                    </Button>
                  </>
                ) : null}

                {showResend && !isError ? (
                  <div className="space-y-2 text-center">
                    <p className="captain-type-meta text-muted-foreground/85">
                      {verify.inboxHint}
                    </p>
                    <p>
                      <button
                        type="button"
                        className={cn(
                          AUTH_TEXT_LINK_GOLD_CLASS,
                          "disabled:pointer-events-none disabled:opacity-50",
                        )}
                        disabled={resending || isVerifying}
                        onClick={() => void resend()}
                      >
                        {resending ? auth.login.sending : verify.resend}
                      </button>
                    </p>
                  </div>
                ) : null}

                {!isVerified && !missingEmail ? (
                  <p className="text-center text-sm leading-relaxed text-muted-foreground">
                    <Link
                      href={loginHref}
                      className={AUTH_TEXT_LINK_GOLD_CLASS}
                    >
                      {auth.login.alreadyHaveAccount}
                    </Link>
                  </p>
                ) : null}

                {missingEmail && showSignUp ? (
                  <p className="text-center text-sm leading-relaxed text-muted-foreground">
                    <Link
                      href={appendCallbackQuery("/sign-up", callbackUrl)}
                      className={AUTH_TEXT_LINK_GOLD_CLASS}
                    >
                      {verify.goSignUp}
                    </Link>
                  </p>
                ) : null}

                {auth.loginPage.trustWhisper?.trim() ? (
                  <p className="auth-login-trust-whisper">
                    {privacyLink ? (
                      <AuthLegalLink
                        href={privacyLink}
                        className="underline-offset-2 hover:text-foreground hover:underline"
                      >
                        {auth.loginPage.trustWhisper}
                      </AuthLegalLink>
                    ) : (
                      auth.loginPage.trustWhisper
                    )}
                  </p>
                ) : null}
              </div>
            </div>

            <p className="auth-conversion-legal">
              <AuthLegalLink href={privacyLink}>
                {auth.site.footerPrivacy}
              </AuthLegalLink>
              {" · "}
              <AuthLegalLink href={legal.imprintHref}>
                {auth.site.footerImprint}
              </AuthLegalLink>
              {" · "}
              <AuthLegalLink href={legal.termsHref}>
                {auth.site.footerTerms}
              </AuthLegalLink>
              <ContractActionInlineLinks />
            </p>
          </div>
        </section>
      </div>
    </AuthMarketingPageShell>
  );
}
