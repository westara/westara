"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { z } from "zod";
import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthConversionProductPanel } from "@/components/auth/auth-conversion-product-panel";
import { AuthAlert } from "@/components/auth/auth-flow-shell";
import { AuthInviteOnlyCallout } from "@/components/auth/auth-invite-only-callout";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { LoginMagicLinkForm } from "@/components/auth/login-magic-link-form";
import { LoginRegisterForm } from "@/components/auth/login-register-form";
import { LoginSignInForm } from "@/components/auth/login-sign-in-form";
import { LoginTwoFactorForm } from "@/components/auth/login-two-factor-form";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import { useTurnstile } from "@/components/auth/turnstile-field";
import { ContractActionInlineLinks } from "@/components/legal/contract-action-links";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment } from "@/hooks/use-deployment";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";
import {
  navigateAfterCredentialsSignIn,
  signInWithCredentials,
  warmCredentialsCsrf,
} from "@/lib/auth/auth-credentials-signin-client";
import { signInWithEmail } from "@/lib/auth/auth-email-signin-client";
import {
  buildVerifyEmailPath,
  clearEmailVerifiedAck,
  matchesEmailVerifiedAck,
  normalizeAuthEmailParam,
} from "@/lib/auth/email-verification-shared";
import {
  FORGOT_PASSWORD_RESEND_COOLDOWN_SEC,
  isSilentEmailSignInError,
  maskAuthEmail,
  withForgotPasswordCallback,
} from "@/lib/auth/forgot-password-shared";
import { firstUnmetPasswordRequirement } from "@/lib/auth/password";
import {
  TURNSTILE_ACTIONS,
  turnstileGateFailureCopy,
} from "@/lib/auth/turnstile-shared";
import {
  AUTH_SECONDARY_ACTION_ROW_CLASS,
  AUTH_TEXT_LINK_BUTTON_GOLD_CLASS,
  AUTH_TEXT_LINK_BUTTON_MUTED_CLASS,
  AUTH_TEXT_LINK_GOLD_CLASS,
} from "@/lib/captain/auth/auth-conversion-ui-shared";
import {
  parseSignupAttribution,
  signupAttributionToPayload,
} from "@/lib/captain/auth/signup-attribution-shared";
import { NOTES_CHECKBOX_TEXT_KEY } from "@/lib/captain/comms/email-notes-checkbox-shared";
import {
  householdInviteCallbackPath,
  householdInviteSignUpHref,
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type AuthView = "signin" | "magic" | "register";

/**
 * Resend countdown clock. `Date.now` stays out of render (`react-hooks/purity`).
 * The snapshot is a cached millisecond; the interval publishes a new one.
 */
const cooldownListeners = new Set<() => void>();
let cooldownNowMs = 0;
let cooldownTimer: ReturnType<typeof setInterval> | null = null;

function subscribeCooldownNow(onStoreChange: () => void) {
  cooldownListeners.add(onStoreChange);
  if (cooldownTimer == null) {
    cooldownNowMs = Date.now();
    cooldownTimer = setInterval(() => {
      cooldownNowMs = Date.now();
      for (const listener of cooldownListeners) listener();
    }, 250);
  }
  return () => {
    cooldownListeners.delete(onStoreChange);
    if (cooldownListeners.size === 0 && cooldownTimer != null) {
      clearInterval(cooldownTimer);
      cooldownTimer = null;
      cooldownNowMs = 0;
    }
  };
}

function getCooldownNowMs() {
  return cooldownNowMs;
}

function subscribeCooldownIdle() {
  return () => {};
}

function getCooldownIdleNowMs() {
  return 0;
}

function fieldError(result: z.ZodSafeParseError<unknown>, field: string) {
  return result.error.issues.find((i) => i.path[0] === field)?.message;
}

type LoginScreenProps = {
  allowRegistration?: boolean;
  showSignUpLink?: boolean;
  /** SaaS with registration closed — show request-access path. */
  inviteOnly?: boolean;
  /**
   * Live household invite (server-resolved). Shape-only 64-hex in the
   * callback is not enough — expired tokens must not hide invite-only copy.
   */
  liveInviteJoin?: boolean;
  privacyHref?: string;
  siteHomeHref?: string;
  twoFactorPending?: boolean;
};

export function LoginScreen({
  allowRegistration = true,
  showSignUpLink = false,
  inviteOnly = false,
  liveInviteJoin = false,
  privacyHref,
  siteHomeHref,
  twoFactorPending = false,
}: LoginScreenProps) {
  const auth = useAuthCopy();
  const runtime = useDeployment();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeAuthCallbackPath(searchParams.get("callbackUrl"));
  const inviteToken =
    householdInviteTokenFromCallback(callbackUrl) ||
    parseHouseholdInviteToken(searchParams.get("inviteToken"));
  const inviteJoin = liveInviteJoin;
  const emailFromQuery = normalizeAuthEmailParam(searchParams.get("email"));
  const signUpHref = inviteToken
    ? householdInviteSignUpHref({
        token: inviteToken,
        email: emailFromQuery,
      })
    : appendCallbackQuery("/sign-up", callbackUrl);
  const authErrorCode = searchParams.get("error");
  const showVerifiedBanner = searchParams.get("verified") === "1";
  const showRegisteredBanner = searchParams.get("registered") === "1";
  const registrationClosed =
    searchParams.get("registration") === "closed" && !inviteJoin;
  const initialMagicSent =
    searchParams.get("verify") === "1" || searchParams.get("sent") === "1";

  const [view, setView] = useState<AuthView>(
    initialMagicSent || searchParams.get("magic") === "1" ? "magic" : "signin",
  );
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  /** Set when credentials sign-in fails with EMAIL_NOT_VERIFIED — deep-link to resend. */
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [magicSent, setMagicSent] = useState(initialMagicSent);
  const [sentMask, setSentMask] = useState<string | null>(
    initialMagicSent && emailFromQuery ? maskAuthEmail(emailFromQuery) : null,
  );
  const [resendEpoch, setResendEpoch] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  /** URL `?error=` survives view switches; dismiss on submit / switch. */
  const [dismissedUrlError, setDismissedUrlError] = useState(false);

  const [signInEmail, setSignInEmail] = useState(emailFromQuery);
  const [signInPassword, setSignInPassword] = useState("");
  const [magicEmail, setMagicEmail] = useState(emailFromQuery);
  const [registerName, setRegisterName] = useState("");
  const [registerEmail, setRegisterEmail] = useState(emailFromQuery);
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerNotesConsent, setRegisterNotesConsent] = useState(false);

  // Eager interaction-only: challenge starts on page load so a token is ready
  // before submit (Cloudflare-recommended). Deferred execute raced cold first clicks.
  const loginTurnstile = useTurnstile(TURNSTILE_ACTIONS.login);
  const magicTurnstile = useTurnstile(TURNSTILE_ACTIONS.magicLink);
  const registerTurnstile = useTurnstile(TURNSTILE_ACTIONS.register);

  useEffect(() => {
    trackAuthConversionEvent("auth.login.view", { surface: "login" });
    // Warm NextAuth CSRF cookie while the user types (avoids first-POST bounce).
    warmCredentialsCsrf();
  }, []);

  // Tick only while a sign-in link is on screen. Idle snapshot is 0 so the
  // sign-in form does not re-render on the interval.
  const clockMs = useSyncExternalStore(
    magicSent ? subscribeCooldownNow : subscribeCooldownIdle,
    magicSent ? getCooldownNowMs : getCooldownIdleNowMs,
    getCooldownIdleNowMs,
  );
  const cooldownMs = FORGOT_PASSWORD_RESEND_COOLDOWN_SEC * 1000;
  // ?sent=1 / ?verify=1 starts magicSent with no epoch. Stamp it once the
  // client clock exists — never from 0, which would expire the cooldown.
  if (magicSent && resendEpoch === 0 && clockMs > 0) {
    setResendEpoch(clockMs + cooldownMs);
  } else if (!magicSent && resendEpoch !== 0) {
    setResendEpoch(0);
  }

  const resendSeconds = !magicSent
    ? 0
    : resendEpoch > 0 && clockMs > 0
      ? Math.max(0, Math.ceil((resendEpoch - clockMs) / 1000))
      : FORGOT_PASSWORD_RESEND_COOLDOWN_SEC;

  const effectiveShowSignUpLink = showSignUpLink || inviteJoin;
  const showInlineRegister =
    allowRegistration && !showSignUpLink && !inviteJoin;

  const bannerError =
    formError ??
    (!dismissedUrlError && authErrorCode
      ? auth.authError(authErrorCode)
      : null);

  const cardSubtitle = auth.login.cardSubtitles[view];

  function dismissUrlError() {
    setDismissedUrlError(true);
    if (!authErrorCode) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("error");
    const next = params.toString();
    router.replace(next ? `/login?${next}` : "/login", { scroll: false });
  }

  function switchView(next: AuthView) {
    setView(next);
    setFormError(null);
    setFieldErrors({});
    setUnverifiedEmail(null);
    setMagicSent(false);
    setResendEpoch(0);
    dismissUrlError();
  }

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setUnverifiedEmail(null);
    dismissUrlError();

    const parsed = auth.signInSchema.safeParse({
      email: signInEmail,
      password: signInPassword,
    });

    if (!parsed.success) {
      setFieldErrors({
        email: fieldError(parsed, "email") ?? "",
        password: fieldError(parsed, "password") ?? "",
      });
      return;
    }

    const normalizedEmail = parsed.data.email.trim().toLowerCase();

    // Snapshot at click — token is single-use; do not re-read React state mid-flight.
    const turnstileToken = loginTurnstile.getToken();
    if (loginTurnstile.enabled && !turnstileToken) {
      setFormError(auth.errors.turnstileRequired);
      loginTurnstile.reset();
      return;
    }

    await withBusy(setSubmitting, async () => {
      const outcome = await signInWithCredentials({
        email: normalizedEmail,
        password: parsed.data.password,
        turnstileToken: turnstileToken || undefined,
        callbackUrl,
        surface: "login",
      });

      if (!outcome.ok) {
        setFormError(auth.authError(outcome.errorCode));
        if (outcome.errorCode === "EMAIL_NOT_VERIFIED") {
          setUnverifiedEmail(normalizedEmail);
          // Stale same-tab ack would make /verify-email look "verified" with no resend.
          if (matchesEmailVerifiedAck(normalizedEmail)) {
            clearEmailVerifiedAck();
          }
        }
        loginTurnstile.reset();
        trackAuthConversionEvent("auth.login.submit_error", {
          surface: "login",
          errorCode: outcome.errorCode,
        });
        return;
      }

      trackAuthConversionEvent("auth.login.submit_success", {
        surface: "login",
      });
      navigateAfterCredentialsSignIn(callbackUrl);
    });
  }

  async function onMagicLink(e?: React.FormEvent) {
    e?.preventDefault();
    setFormError(null);
    setFieldErrors({});
    dismissUrlError();

    const parsed = auth.magicLinkSchema.safeParse({ email: magicEmail });
    if (!parsed.success) {
      const message = fieldError(parsed, "email") ?? "";
      if (magicSent) setFormError(message);
      else setFieldErrors({ email: message });
      return;
    }

    const magicToken = magicTurnstile.getToken();
    if (magicTurnstile.enabled && !magicToken) {
      setFormError(auth.errors.turnstileRequired);
      magicTurnstile.reset();
      return;
    }

    await withBusy(setSubmitting, async () => {
      try {
        if (magicTurnstile.enabled) {
          // Siteverify + short-lived pass cookie; Email provider cannot carry
          // the raw token into sendVerificationRequest.
          const gate = await fetch("/api/auth/turnstile", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "same-origin",
            body: JSON.stringify({
              token: magicToken,
              action: TURNSTILE_ACTIONS.magicLink,
            }),
          });
          if (!gate.ok) {
            // 503 = check temporarily unavailable, not a failed challenge.
            setFormError(
              turnstileGateFailureCopy(gate.status) === "unavailable"
                ? auth.authError("Configuration")
                : auth.errors.turnstileFailed,
            );
            magicTurnstile.reset();
            return;
          }
        }

        const normalizedEmail = parsed.data.email.trim().toLowerCase();
        const outcome = await signInWithEmail({
          email: normalizedEmail,
          callbackUrl: withForgotPasswordCallback(callbackUrl),
          surface: "login",
        });

        const silent =
          !outcome.ok && isSilentEmailSignInError(outcome.errorCode);
        if (!outcome.ok && !silent) {
          setFormError(auth.authError(outcome.errorCode));
          magicTurnstile.reset();
          trackAuthConversionEvent("auth.login.submit_error", {
            surface: "login",
            errorCode: outcome.errorCode,
          });
          return;
        }

        // Token + pass cookie are single-use; remount before another send.
        // A silent denial (unknown mailbox) uses the same screen and does
        // not reveal that no mail was sent.
        magicTurnstile.reset();
        setSentMask(maskAuthEmail(normalizedEmail));
        setResendEpoch(Date.now() + FORGOT_PASSWORD_RESEND_COOLDOWN_SEC * 1000);
        setMagicSent(true);
      } catch {
        setFormError(auth.errors.emailSignin);
        magicTurnstile.reset();
      }
    });
  }

  async function onRegister(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = auth.registerSchema.safeParse({
      email: registerEmail,
      password: registerPassword,
      displayName: registerName || undefined,
    });

    if (!parsed.success) {
      const errors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "");
        if (key && !errors[key]) errors[key] = issue.message;
      }
      setFieldErrors(errors);
      return;
    }

    const unmet = firstUnmetPasswordRequirement(parsed.data.password, {
      email: parsed.data.email,
    });
    if (unmet) {
      setFieldErrors({ password: auth.form.passwordReqs[unmet] });
      return;
    }

    const registerToken = registerTurnstile.getToken();
    if (registerTurnstile.enabled && !registerToken) {
      setFormError(auth.errors.turnstileRequired);
      registerTurnstile.reset();
      return;
    }

    await withBusy(setSubmitting, async () => {
      try {
        await captainFetchJson("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: parsed.data.email.trim().toLowerCase(),
            password: parsed.data.password,
            displayName: parsed.data.displayName?.trim() || undefined,
            turnstileToken: registerToken || undefined,
            productNotesConsent: registerNotesConsent || undefined,
            ...(registerNotesConsent
              ? { notesConsentTextKey: NOTES_CHECKBOX_TEXT_KEY }
              : {}),
            attribution: signupAttributionToPayload(
              parseSignupAttribution(searchParams),
            ),
          }),
        });

        // Register siteverify already consumed the token (single-use). When
        // Turnstile is on, land on sign-in with the success banner instead of
        // replaying the same token into credentials.
        if (registerTurnstile.enabled) {
          router.push(appendCallbackQuery("/login?registered=1", callbackUrl));
          return;
        }

        const outcome = await signInWithCredentials({
          email: parsed.data.email.trim().toLowerCase(),
          password: parsed.data.password,
          callbackUrl,
          surface: "login",
        });

        if (!outcome.ok) {
          switchView("signin");
          setSignInEmail(parsed.data.email);
          setFormError(auth.authError(outcome.errorCode));
          trackAuthConversionEvent("auth.login.submit_error", {
            surface: "login",
            errorCode: outcome.errorCode,
          });
          return;
        }

        navigateAfterCredentialsSignIn(callbackUrl);
      } catch (err) {
        setFormError(
          err instanceof CaptainFetchError && err.message.trim()
            ? err.message
            : auth.errors.couldNotCreateAccount,
        );
        registerTurnstile.reset();
      }
    });
  }

  /** Card H2 only for inline register — password is default; magic is a quiet text path. */
  const showCardTitle = view === "register";
  const legal = useMarketingLegalHrefs();
  const privacyLink = privacyHref ?? legal.privacyHref;

  function openMagicLink() {
    // Carry typed email into magic form so the user does not re-type.
    if (signInEmail.trim()) setMagicEmail(signInEmail);
    switchView("magic");
  }

  function openPasswordSignIn() {
    if (magicEmail.trim()) setSignInEmail(magicEmail);
    switchView("signin");
  }

  return (
    <AuthMarketingPageShell
      activePage="login"
      showSignUp={effectiveShowSignUpLink}
      mutedBackground
      siteHomeHref={siteHomeHref}
    >
      <div className="auth-conversion marketing-hero-enter">
        <AuthConversionProductPanel variant="login" />

        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">
            {twoFactorPending ? null : (
              <AuthConversionFormHeader
                title={auth.loginPage.headline}
                subtitle={auth.loginPage.subtitle}
              />
            )}

            {(inviteOnly || registrationClosed) && !inviteJoin ? (
              <AuthInviteOnlyCallout className="mt-5" />
            ) : null}

            <div className="auth-conversion-card">
              {twoFactorPending ? (
                <LoginTwoFactorForm />
              ) : (
                <>
                  {showVerifiedBanner ? (
                    <div className="mb-4">
                      <AuthAlert variant="success">
                        {auth.login.banners.verified}
                      </AuthAlert>
                    </div>
                  ) : null}

                  {showRegisteredBanner && !showVerifiedBanner ? (
                    <div className="mb-4">
                      <AuthAlert variant="success">
                        {auth.login.banners.registered}
                      </AuthAlert>
                    </div>
                  ) : null}

                  {showCardTitle ? (
                    <div className="mb-4">
                      <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                        {auth.login.views[view]}
                      </h2>
                      {cardSubtitle ? (
                        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                          {cardSubtitle}
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {bannerError ? (
                    <div
                      className="mb-4 rounded-lg border border-destructive/30 bg-destructive/8 px-3 py-2.5 text-sm text-destructive"
                      role="alert"
                    >
                      <p>{bannerError}</p>
                      {unverifiedEmail ? (
                        <p className="mt-2">
                          <Link
                            href={appendCallbackQuery(
                              buildVerifyEmailPath(unverifiedEmail),
                              callbackUrl,
                            )}
                            className="font-medium underline underline-offset-2 hover:text-destructive/90"
                          >
                            {auth.errors.emailNotVerifiedCta}
                          </Link>
                        </p>
                      ) : null}
                    </div>
                  ) : null}

                  {view === "signin" ? (
                    <>
                      <LoginSignInForm
                        email={signInEmail}
                        password={signInPassword}
                        onEmailChange={setSignInEmail}
                        onPasswordChange={setSignInPassword}
                        showPassword={showPassword}
                        onToggleShowPassword={() => setShowPassword((v) => !v)}
                        fieldErrors={fieldErrors}
                        submitting={submitting}
                        onSubmit={onSignIn}
                        labels={{
                          email: auth.form.email,
                          emailPlaceholder: auth.form.emailPlaceholder,
                          password: auth.form.password,
                          passwordPlaceholder: auth.form.passwordPlaceholder,
                          showPassword: auth.form.showPassword,
                          hidePassword: auth.form.hidePassword,
                          forgotPassword: auth.login.forgotPassword,
                          submit: auth.login.views.signin,
                          submitting: auth.login.signingIn,
                          trustWhisper: auth.loginPage.trustWhisper,
                        }}
                        privacyLink={privacyLink}
                        turnstile={loginTurnstile}
                        onForgotPassword={openMagicLink}
                      />
                      <OauthButtons
                        googleEnabled={runtime.googleLoginEnabled}
                        appleEnabled={runtime.appleLoginEnabled && !inviteToken}
                        callbackUrl={
                          inviteToken
                            ? householdInviteCallbackPath(inviteToken)
                            : callbackUrl
                        }
                        attribution={signupAttributionToPayload(
                          parseSignupAttribution(searchParams),
                        )}
                        labels={auth.oauth}
                        onError={(code) => setFormError(auth.authError(code))}
                        className="mt-4"
                      />
                    </>
                  ) : null}

                  {view === "magic" ? (
                    <>
                      <LoginMagicLinkForm
                        email={magicEmail}
                        onEmailChange={setMagicEmail}
                        fieldErrors={fieldErrors}
                        submitting={submitting}
                        magicSent={magicSent}
                        resendCooldownSeconds={resendSeconds}
                        onSubmit={(event) => void onMagicLink(event)}
                        onResend={() => void onMagicLink()}
                        labels={{
                          email: auth.form.email,
                          emailPlaceholder: auth.form.emailPlaceholder,
                          magicIntro: auth.login.magicIntro,
                          sent: sentMask
                            ? auth.login.forgotSent(sentMask)
                            : auth.login.forgotSentGeneric,
                          sentEmail: sentMask,
                          spamHint: auth.login.forgotSpamHint,
                          sendMagicLink: auth.login.sendMagicLink,
                          sending: auth.login.sending,
                          resend: auth.login.resendSignInLink,
                          resendIn:
                            auth.login.resendSignInLinkIn(resendSeconds),
                        }}
                        turnstile={magicTurnstile}
                      />
                      {!magicSent ? (
                        <p className="auth-login-magic-whisper">
                          <button
                            type="button"
                            onClick={openPasswordSignIn}
                            className={AUTH_TEXT_LINK_BUTTON_MUTED_CLASS}
                          >
                            {auth.login.usePasswordInstead}
                          </button>
                        </p>
                      ) : null}
                    </>
                  ) : null}

                  {view === "register" ? (
                    <LoginRegisterForm
                      name={registerName}
                      email={registerEmail}
                      password={registerPassword}
                      onNameChange={setRegisterName}
                      onEmailChange={setRegisterEmail}
                      onPasswordChange={setRegisterPassword}
                      showPassword={showPassword}
                      onToggleShowPassword={() => setShowPassword((v) => !v)}
                      fieldErrors={fieldErrors}
                      submitting={submitting}
                      onSubmit={onRegister}
                      onSwitchToSignIn={() => switchView("signin")}
                      labels={{
                        displayName: auth.form.displayName,
                        namePlaceholder: auth.form.namePlaceholder,
                        email: auth.form.email,
                        emailPlaceholder: auth.form.emailPlaceholder,
                        password: auth.form.password,
                        passwordMinPlaceholder:
                          auth.form.passwordMinPlaceholder,
                        showPassword: auth.form.showPassword,
                        hidePassword: auth.form.hidePassword,
                        createAccount: auth.login.createAccount,
                        creatingAccount: auth.login.creatingAccount,
                        alreadyHaveAccount: auth.login.alreadyHaveAccount,
                        passwordReqsAria: auth.form.passwordReqsAria,
                        passwordReqs: auth.form.passwordReqs,
                      }}
                      turnstile={registerTurnstile}
                      notesConsent={registerNotesConsent}
                      onNotesConsentChange={setRegisterNotesConsent}
                    />
                  ) : null}

                  {view !== "register" &&
                  (effectiveShowSignUpLink || showInlineRegister) ? (
                    <p className={AUTH_SECONDARY_ACTION_ROW_CLASS}>
                      {effectiveShowSignUpLink ? (
                        <>
                          {auth.login.newHere}{" "}
                          <Link
                            href={signUpHref}
                            className={AUTH_TEXT_LINK_GOLD_CLASS}
                          >
                            {auth.login.createAnAccount}
                          </Link>
                        </>
                      ) : (
                        <>
                          {auth.login.needAccount}{" "}
                          <button
                            type="button"
                            onClick={() => switchView("register")}
                            className={AUTH_TEXT_LINK_BUTTON_GOLD_CLASS}
                          >
                            {auth.login.createOne}
                          </button>
                        </>
                      )}
                    </p>
                  ) : null}
                </>
              )}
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
