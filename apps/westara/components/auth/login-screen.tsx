"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";
import type { z } from "zod";

import {
  AuthInboxStep,
  EmailLinkCheck,
} from "@/components/auth/auth-inbox-step";
import { AuthInviteOnlyCallout } from "@/components/auth/auth-invite-only-callout";
import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { LoginMagicLinkForm } from "@/components/auth/login-magic-link-form";
import { LoginRegisterForm } from "@/components/auth/login-register-form";
import { LoginSignInForm } from "@/components/auth/login-sign-in-form";
import { LoginTwoFactorForm } from "@/components/auth/login-two-factor-form";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import { useTurnstile } from "@/components/auth/turnstile-field";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment } from "@/hooks/use-deployment";
import { useEmailLink } from "@/hooks/use-email-link";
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
import {
  buildVerifyEmailPath,
  clearEmailVerifiedAck,
  matchesEmailVerifiedAck,
  normalizeAuthEmailParam,
} from "@/lib/auth/email-verification-shared";
import {
  isSetPasswordCallback,
  withForgotPasswordCallback,
} from "@/lib/auth/forgot-password-shared";
import { firstUnmetPasswordRequirement } from "@/lib/auth/password-policy-shared";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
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

/**
 * `link`: sign in with an emailed link. `forgot`: the same mail, but the
 * person wants to set a password afterwards.
 */
type AuthView = "signin" | "link" | "forgot" | "register";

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
  /**
   * Self-hosted (sovereign): no sign-up, invites or email flows. Shows the
   * "the server admin creates accounts" note instead.
   */
  sovereignAdminAccounts?: boolean;
};

export function LoginScreen({
  allowRegistration = true,
  showSignUpLink = false,
  inviteOnly = false,
  liveInviteJoin = false,
  privacyHref,
  siteHomeHref,
  twoFactorPending = false,
  sovereignAdminAccounts = false,
}: LoginScreenProps) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage.login");
  const runtime = useDeployment();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeAuthCallbackPath(searchParams.get("callbackUrl"));
  const inviteToken =
    householdInviteTokenFromCallback(callbackUrl) ||
    parseHouseholdInviteToken(searchParams.get("inviteToken"));
  const selfHosted = sovereignAdminAccounts;
  const inviteJoin = liveInviteJoin && !selfHosted;
  const emailFromQuery = normalizeAuthEmailParam(searchParams.get("email"));
  const signUpHref = inviteToken
    ? householdInviteSignUpHref({
        token: inviteToken,
        email: emailFromQuery,
      })
    : appendCallbackQuery("/sign-up", callbackUrl);
  const authErrorCode = searchParams.get("error");
  const linkExpired = authErrorCode === "Verification";
  const showVerifiedBanner = searchParams.get("verified") === "1";
  const showRegisteredBanner = searchParams.get("registered") === "1";
  const showSetupBanner = searchParams.get("setup") === "1";
  const emailAvailable =
    !selfHosted &&
    (runtime.mode !== "sovereign" || runtime.emailDeliveryConfigured !== false);
  const registrationClosed =
    !selfHosted && searchParams.get("registration") === "closed" && !inviteJoin;
  const mailSent =
    searchParams.get("verify") === "1" || searchParams.get("sent") === "1";

  const [view, setView] = useState<AuthView>(() => {
    if (
      emailAvailable &&
      (mailSent || linkExpired || searchParams.get("magic") === "1")
    ) {
      return isSetPasswordCallback(callbackUrl) ? "forgot" : "link";
    }
    return "signin";
  });
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  /** Set when credentials sign-in fails with EMAIL_NOT_VERIFIED — deep-link to resend. */
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  /** URL `?error=` survives view switches; dismiss on submit / switch. */
  const [dismissedUrlError, setDismissedUrlError] = useState(false);
  /** The bot check for mails starts with the first request, not on page load. */
  const [linkAsked, setLinkAsked] = useState(false);

  // One address for every view, so nobody types it twice.
  const [email, setEmail] = useState(emailFromQuery);
  const [signInPassword, setSignInPassword] = useState("");
  const [registerName, setRegisterName] = useState("");
  const [registerPassword, setRegisterPassword] = useState("");
  const [registerNotesConsent, setRegisterNotesConsent] = useState(false);

  // Eager interaction-only: challenge starts on page load so a token is ready
  // before submit (Cloudflare-recommended). Deferred execute raced cold first clicks.
  const loginTurnstile = useTurnstile(TURNSTILE_ACTIONS.login);
  const registerTurnstile = useTurnstile(TURNSTILE_ACTIONS.register);
  const link = useEmailLink({
    surface: "login",
    initialSent: mailSent
      ? { email: emailFromQuery || null, callbackUrl }
      : null,
  });

  useEffect(() => {
    trackAuthConversionEvent("auth.login.view", { surface: "login" });
    // Warm NextAuth CSRF cookie while the user types (avoids first-POST bounce).
    warmCredentialsCsrf();
  }, []);

  const effectiveShowSignUpLink = !selfHosted && (showSignUpLink || inviteJoin);
  const showInlineRegister =
    !selfHosted && allowRegistration && !showSignUpLink && !inviteJoin;
  const bannerError =
    formError ??
    link.error ??
    (!dismissedUrlError && authErrorCode
      ? auth.authError(authErrorCode)
      : null);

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
    link.restart();
    dismissUrlError();
  }

  async function onSignIn(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setUnverifiedEmail(null);
    dismissUrlError();

    const parsed = auth.signInSchema.safeParse({
      email: email.trim(),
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

    await withBusy(setSubmitting, async () => {
      let turnstileToken = "";
      try {
        turnstileToken = await loginTurnstile.waitForToken();
      } catch {
        setFormError(auth.errors.turnstileRequired);
        loginTurnstile.reset();
        return;
      }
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

  /** Send right away: the typed address is all a link needs. */
  async function requestLink(next: "link" | "forgot") {
    setFormError(null);
    setFieldErrors({});
    setUnverifiedEmail(null);
    const parsed = auth.magicLinkSchema.safeParse({ email: email.trim() });
    if (!parsed.success) {
      setFieldErrors({ email: fieldError(parsed, "email") ?? "" });
      return;
    }
    dismissUrlError();
    setLinkAsked(true);
    const ok = await link.send({
      email: parsed.data.email.toLowerCase(),
      callbackUrl:
        next === "forgot"
          ? withForgotPasswordCallback(callbackUrl)
          : callbackUrl,
    });
    if (ok) setView(next);
  }

  async function onRegister(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = auth.registerSchema.safeParse({
      email: email.trim(),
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
          setEmail(parsed.data.email);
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

  if (link.sent) {
    return (
      <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
        <AuthInboxStep link={link} setsPassword={view === "forgot"} />
      </AuthStage>
    );
  }

  if (twoFactorPending) {
    return (
      <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
        <LoginTwoFactorForm />
      </AuthStage>
    );
  }

  const header = {
    signin: { title: t.rich("title", stageEmphasis), sub: null },
    link: { title: t.rich("linkTitle", stageEmphasis), sub: t("linkSub") },
    forgot: {
      title: t.rich("forgotTitle", stageEmphasis),
      sub: t("forgotSub"),
    },
    register: {
      title: auth.login.views.register,
      sub: auth.login.cardSubtitles.register,
    },
  }[view];

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader
        key={view}
        title={header.title}
        sub={bannerError && linkExpired ? null : header.sub}
      />
      <div className="auth-stage__body">
        {(inviteOnly || registrationClosed) && !inviteJoin ? (
          <AuthInviteOnlyCallout />
        ) : null}
        {showVerifiedBanner || showRegisteredBanner || showSetupBanner ? (
          <AuthStageNote tone="done">
            {showVerifiedBanner
              ? auth.login.banners.verified
              : auth.login.banners.registered}
          </AuthStageNote>
        ) : null}
        {bannerError ? (
          <AuthStageNote tone="error">
            {bannerError}
            {unverifiedEmail ? (
              <>
                {" "}
                <Link
                  href={appendCallbackQuery(
                    buildVerifyEmailPath(unverifiedEmail),
                    callbackUrl,
                  )}
                  className="auth-link auth-link--inline"
                >
                  {auth.errors.emailNotVerifiedCta}
                </Link>
              </>
            ) : null}
          </AuthStageNote>
        ) : null}

        {view === "signin" ? (
          <>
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
            />
            <LoginSignInForm
              email={email}
              password={signInPassword}
              onEmailChange={setEmail}
              onPasswordChange={setSignInPassword}
              showPassword={showPassword}
              onToggleShowPassword={() => setShowPassword((v) => !v)}
              fieldErrors={fieldErrors}
              submitting={submitting}
              onSubmit={(event) => void onSignIn(event)}
              onForgotPassword={() => {
                switchView("forgot");
                // The address is already there: no second click for it.
                if (
                  auth.magicLinkSchema.safeParse({ email: email.trim() })
                    .success
                )
                  void requestLink("forgot");
              }}
              showForgotPassword={emailAvailable}
              turnstile={loginTurnstile}
            />
            {emailAvailable ? (
              <div className="auth-stage__next">
                <StageButton
                  tone="plain"
                  busy={link.sending}
                  onClick={() => void requestLink("link")}
                >
                  {t("linkInstead")}
                </StageButton>
                {linkAsked ? <EmailLinkCheck link={link} /> : null}
              </div>
            ) : (
              <p className="auth-stage__fine">{t("noEmailRecoveryHint")}</p>
            )}
          </>
        ) : null}

        {view === "link" || view === "forgot" ? (
          <>
            <LoginMagicLinkForm
              email={email}
              onEmailChange={setEmail}
              error={fieldErrors.email}
              onSubmit={(event) => {
                event.preventDefault();
                void requestLink(view);
              }}
              link={link}
              submitLabel={t("sendLink")}
            />
            <button
              type="button"
              onClick={() => switchView("signin")}
              className="auth-link auth-stage__next"
            >
              {t("usePassword")}
            </button>
          </>
        ) : null}

        {view === "register" ? (
          <LoginRegisterForm
            name={registerName}
            email={email}
            password={registerPassword}
            onNameChange={setRegisterName}
            onEmailChange={setEmail}
            onPasswordChange={setRegisterPassword}
            showPassword={showPassword}
            onToggleShowPassword={() => setShowPassword((v) => !v)}
            fieldErrors={fieldErrors}
            submitting={submitting}
            onSubmit={(event) => void onRegister(event)}
            onSwitchToSignIn={() => switchView("signin")}
            turnstile={registerTurnstile}
            notesConsent={registerNotesConsent}
            onNotesConsentChange={setRegisterNotesConsent}
          />
        ) : null}

        {view === "signin" && effectiveShowSignUpLink ? (
          <p className="auth-stage__switch">
            {auth.login.newHere}{" "}
            <Link href={signUpHref} className="auth-link">
              {auth.site.headerCta}
            </Link>
          </p>
        ) : null}
        {view === "signin" && selfHosted ? (
          <p
            className="auth-stage__switch"
            data-testid="sovereign-admin-accounts-note"
          >
            {t("adminCreatesAccounts")}
          </p>
        ) : null}
        {view === "signin" && showInlineRegister ? (
          <p className="auth-stage__switch">
            {auth.login.needAccount}{" "}
            <button
              type="button"
              onClick={() => switchView("register")}
              className="auth-link"
            >
              {auth.login.createOne}
            </button>
          </p>
        ) : null}
      </div>
    </AuthStage>
  );
}
