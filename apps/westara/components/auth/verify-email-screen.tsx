"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { ConfirmWithPasswordForm } from "@/components/auth/confirm-with-password-form";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";
import {
  type ConfirmEmailResult,
  postConfirmEmail,
} from "@/lib/auth/confirm-email-client";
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
import { withBusy } from "@/lib/react/with-busy-shared";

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
  const t = useTranslations("auth.stage.inbox");
  const tConfirm = useTranslations("auth.stage.confirmEmail");
  const verify = auth.verifyEmail;
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = normalizeAuthEmailParam(
    searchParams.get("email") ?? initialEmail,
  );
  const tokenFromUrl = searchParams.get("token")?.trim() ?? "";
  const callbackUrl = searchParams.get("callbackUrl");

  // Always "pending" first, like the server. A different first render makes
  // React build the whole page anew; an effect below reads the stored answer.
  const [status, setStatus] = useState<VerifyStatus>("pending");
  const [message, setMessage] = useState<string | null>(null);
  const [messageVariant, setMessageVariant] = useState<"error" | "info">(
    "info",
  );
  const [resending, setResending] = useState(false);
  /** "I don't know the password": sign in with an emailed code next. */
  const [passwordGone, setPasswordGone] = useState(false);
  // sessionStorage is client-only. Keep the first render identical on server
  // and client; the mount effect below hydrates the local-dev confirm shortcut.
  const [devVerifyPath, setDevVerifyPath] = useState<string | null>(null);

  const loginHref = appendCallbackQuery(
    status === "verified"
      ? `${buildLoginAfterVerifyPath(email)}${passwordGone ? "&magic=1" : ""}`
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

  function showVerified() {
    markVerifiedLocally(email);
    setStatus("verified");
    setMessage(null);
  }

  async function confirmEmail(
    proof: { password: string } | { withoutPassword: true },
  ): Promise<ConfirmEmailResult> {
    setMessage(null);
    const result = await postConfirmEmail("/api/auth/verify-email", {
      email,
      token: tokenFromUrl,
      ...proof,
    });
    if (result === "ok" || result === "wrong_password") return result;
    setMessageVariant("error");
    if (result === "wait") setMessage(auth.errors.rateLimited);
    else if (result === "failed") setMessage(auth.errors.configuration);
    else {
      setStatus("error");
      setMessage(verify.verificationFailed);
    }
    return result;
  }

  async function confirmWithoutPassword() {
    if (status === "verifying") return;
    setStatus("verifying");
    const result = await confirmEmail({ withoutPassword: true });
    if (result === "ok") {
      setPasswordGone(true);
      showVerified();
      return;
    }
    if (result !== "link") setStatus("pending");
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
    : missingEmail || tokenFromUrl
      ? verify.titlePending
      : t.rich("title", stageEmphasis);
  const subtitle = isVerified
    ? verify.subtitleVerified
    : missingEmail
      ? verify.missingEmail
      : isError
        ? null
        : tokenFromUrl
          ? tConfirm("signupSub")
          : verify.subtitlePending;
  const canConfirm =
    !isVerified && !isError && Boolean(tokenFromUrl) && hasEmail;

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader title={headline} sub={subtitle} />
      {hasEmail && !canConfirm ? (
        <p className="auth-stage__address">{email}</p>
      ) : null}
      <div className="auth-stage__body">
        {message && (isError || status === "pending") ? (
          <AuthStageNote
            tone={isError || messageVariant === "error" ? "error" : "info"}
          >
            {message}
          </AuthStageNote>
        ) : null}

        {isVerified || missingEmail ? (
          <Link href={loginHref} className="auth-btn auth-btn--main">
            {isVerified ? verify.continueSignIn : verify.backSignIn}
          </Link>
        ) : null}

        {canConfirm ? (
          <>
            <ConfirmWithPasswordForm
              email={email}
              callbackUrl={safeAuthCallbackPath(callbackUrl)}
              confirm={async (password) => {
                const result = await confirmEmail({ password });
                if (result === "ok") return null;
                return result === "wrong_password"
                  ? { field: tConfirm("wrongPassword") }
                  : {};
              }}
              onConfirmed={showVerified}
            />
            <div className="auth-stage__next">
              <StageButton
                tone="plain"
                busy={isVerifying}
                onClick={() => void confirmWithoutPassword()}
              >
                {tConfirm("noPassword")}
              </StageButton>
              <p className="auth-stage__fine">{tConfirm("noPasswordHint")}</p>
            </div>
          </>
        ) : null}

        {showDevConfirm && devVerifyPath ? (
          <div className="auth-stage__stack">
            <p className="auth-stage__fine">
              Local dev: confirmation emails point at <code>localhost</code>,
              which phones and many mail apps cannot open. Use this shortcut on
              this machine.
            </p>
            <Link
              href={appendCallbackQuery(devVerifyPath, callbackUrl)}
              prefetch={false}
              className="auth-btn auth-btn--main"
            >
              Confirm email (local dev)
            </Link>
          </div>
        ) : null}

        {showResend && isError ? (
          <StageButton busy={resending} onClick={() => void resend()}>
            {verify.resend}
          </StageButton>
        ) : null}

        {showResend && !isError && !canConfirm ? (
          <>
            <p className="auth-stage__fine">{t("spam")}</p>
            <button
              type="button"
              className="auth-link"
              disabled={resending || isVerifying}
              onClick={() => void resend()}
            >
              {verify.resend}
            </button>
          </>
        ) : null}

        {!isVerified && !missingEmail && !canConfirm ? (
          <p className="auth-stage__switch">
            {auth.signUp.alreadyHaveAccount}{" "}
            <Link href={loginHref} className="auth-link">
              {auth.site.signIn}
            </Link>
          </p>
        ) : null}

        {missingEmail && showSignUp ? (
          <p className="auth-stage__switch">
            {auth.login.newHere}{" "}
            <Link
              href={appendCallbackQuery("/sign-up", callbackUrl)}
              className="auth-link"
            >
              {auth.site.headerCta}
            </Link>
          </p>
        ) : null}
      </div>
    </AuthStage>
  );
}
