"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import type { z } from "zod";

import {
  AuthInboxOnCard,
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
import { StageSecondary } from "@/components/auth/auth-stage-controls";
import { LoginMagicLinkForm } from "@/components/auth/login-magic-link-form";
import { LoginPasskeyButton } from "@/components/auth/login-passkey-button";
import { LoginSignInForm } from "@/components/auth/login-sign-in-form";
import { LoginTwoFactorForm } from "@/components/auth/login-two-factor-form";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import { useTurnstile } from "@/components/auth/turnstile-field";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment } from "@/hooks/use-deployment";
import { useEmailLink } from "@/hooks/use-email-link";
import { usePasskeySignIn } from "@/hooks/use-passkey-sign-in";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";
import {
  navigateAfterCredentialsSignIn,
  signInWithCredentials,
  warmCredentialsCsrf,
} from "@/lib/auth/auth-credentials-signin-client";
import type { AuthPanelVariant } from "@/lib/auth/auth-panel-variant-shared";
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
import {
  clearPasswordLoginPreference,
  readPasswordLoginPreference,
  readPasswordLoginPreferenceServerSnapshot,
  rememberPasswordLoginPreference,
  subscribePasswordLoginPreference,
} from "@/lib/auth/login-view-preference-client";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import {
  parseSignupAttribution,
  signupAttributionToPayload,
} from "@/lib/captain/auth/signup-attribution-shared";
import {
  householdInviteCallbackPath,
  householdInviteSignUpHref,
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

/**
 * `link`: sign in with an emailed link (SaaS default when email is available).
 * `signin`: password sign-in (self-hosted default, email-unavailable fallback,
 * or chosen deliberately on this browser).
 * `forgot`: emailed link that sets a new password afterwards.
 */
type AuthView = "signin" | "link" | "forgot";

function fieldError(result: z.ZodSafeParseError<unknown>, field: string) {
  return result.error.issues.find((i) => i.path[0] === field)?.message;
}

type LoginScreenProps = {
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
   * "the server admin creates accounts" note instead and stays password-first.
   */
  sovereignAdminAccounts?: boolean;
  panelVariant?: AuthPanelVariant;
  trialDays?: number;
};

export function LoginScreen({
  showSignUpLink = false,
  inviteOnly = false,
  liveInviteJoin = false,
  privacyHref,
  siteHomeHref,
  twoFactorPending = false,
  sovereignAdminAccounts = false,
  panelVariant,
  trialDays = 0,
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
    !selfHosted && runtime.emailDeliveryConfigured !== false;
  const registrationClosed =
    !selfHosted && searchParams.get("registration") === "closed" && !inviteJoin;
  const mailSent =
    searchParams.get("verify") === "1" || searchParams.get("sent") === "1";
  const explicitLinkQuery =
    mailSent || linkExpired || searchParams.get("magic") === "1";

  const prefersPasswordOnBrowser = useSyncExternalStore(
    subscribePasswordLoginPreference,
    readPasswordLoginPreference,
    readPasswordLoginPreferenceServerSnapshot,
  );
  const [manualView, setManualView] = useState<AuthView | null>(null);
  const passwordlessDefault =
    runtime.mode !== "sovereign" && emailAvailable && !prefersPasswordOnBrowser;
  const defaultView: AuthView =
    emailAvailable && explicitLinkQuery
      ? isSetPasswordCallback(callbackUrl)
        ? "forgot"
        : "link"
      : passwordlessDefault
        ? "link"
        : "signin";
  const view = manualView ?? defaultView;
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

  // Eager interaction-only: challenge starts on page load so a token is ready
  // before submit (Cloudflare-recommended). Deferred execute raced cold first clicks.
  const loginTurnstile = useTurnstile(TURNSTILE_ACTIONS.login);
  const link = useEmailLink({
    surface: "login",
    initialSent: mailSent
      ? { email: emailFromQuery || null, callbackUrl }
      : null,
  });

  const passkey = usePasskeySignIn({
    enabled: runtime.passkeysEnabled,
    autofill: view !== "forgot" && !link.sent && !twoFactorPending,
    callbackUrl,
  });

  useEffect(() => {
    trackAuthConversionEvent("auth.login.view", { surface: "login" });
    // Warm NextAuth CSRF cookie while the user types (avoids first-POST bounce).
    warmCredentialsCsrf();
  }, []);

  const effectiveShowSignUpLink = !selfHosted && (showSignUpLink || inviteJoin);
  const bannerError =
    formError ??
    link.error ??
    (passkey.errorCode
      ? passkey.errorCode === "RATE_LIMITED"
        ? auth.authError(passkey.errorCode)
        : passkey.errorCode === "INVALID_PASSKEY"
          ? t("passkeyFailed")
          : t("passkeyUnchecked")
      : null) ??
    (!dismissedUrlError && authErrorCode
      ? auth.authError(authErrorCode)
      : null);

  function dismissUrlError() {
    setDismissedUrlError(true);
    passkey.clearError();
    if (!authErrorCode) return;
    const params = new URLSearchParams(searchParams.toString());
    params.delete("error");
    const next = params.toString();
    router.replace(next ? `/login?${next}` : "/login", { scroll: false });
  }

  function switchView(next: AuthView) {
    setManualView(next);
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

      // Only once it worked: many accounts have no password, and a look at this
      // form must not make it their first screen next time.
      rememberPasswordLoginPreference();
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
    if (ok) {
      if (next === "link") clearPasswordLoginPreference();
      setManualView(next);
    }
  }

  /** Sends at once when the address is there, else opens the form that asks. */
  function linkInstead() {
    if (auth.magicLinkSchema.safeParse({ email: email.trim() }).success)
      void requestLink("link");
    else switchView("link");
  }

  // Calm sign-in (Ops switch): the code field opens on the card with the address.
  const waitingOnCard =
    runtime.calmOnboardingEnabled === true &&
    view === "link" &&
    Boolean(link.sent?.email);

  const tInbox = useTranslations("auth.stage.inbox");
  const tTwoFactor = useTranslations("auth.stage.twoFactor");

  const resolvedPanelVariant: AuthPanelVariant =
    panelVariant ?? (selfHosted ? "selfHosted" : "brand");

  if (link.sent && !waitingOnCard) {
    return (
      <AuthStage
        panelVariant={resolvedPanelVariant}
        trialDays={trialDays}
        siteHomeHref={siteHomeHref}
        privacyHref={privacyHref}
        phoneTitle={tInbox.rich("title", stageEmphasis)}
      >
        <AuthInboxStep link={link} setsPassword={view === "forgot"} />
      </AuthStage>
    );
  }

  if (twoFactorPending) {
    return (
      <AuthStage
        panelVariant={resolvedPanelVariant}
        trialDays={trialDays}
        siteHomeHref={siteHomeHref}
        privacyHref={privacyHref}
        phoneTitle={tTwoFactor.rich("title", stageEmphasis)}
      >
        <LoginTwoFactorForm />
      </AuthStage>
    );
  }

  const passkeyButton = passkey.offered ? (
    <LoginPasskeyButton
      label={t("passkey")}
      hint={t("passkeyHint")}
      cancelled={passkey.cancelled}
      busy={passkey.busy}
      onClick={() => {
        // This way in needs no address: an earlier hint about it is stale.
        setFormError(null);
        setFieldErrors({});
        dismissUrlError();
        void passkey.start();
      }}
    />
  ) : null;

  const header = {
    signin: { title: t.rich("title", stageEmphasis), sub: null },
    link: {
      title: explicitLinkQuery
        ? t.rich("linkTitle", stageEmphasis)
        : t.rich("title", stageEmphasis),
      sub: t("linkSub"),
    },
    forgot: {
      title: t.rich("forgotTitle", stageEmphasis),
      sub: t("forgotSub"),
    },
  }[view];

  const oauthCallbackUrl = inviteToken
    ? householdInviteCallbackPath(inviteToken)
    : callbackUrl;
  const oauthAttribution = signupAttributionToPayload(
    parseSignupAttribution(searchParams),
  );

  const secondaryGroup = (passkeyNode: ReactNode) =>
    runtime.googleLoginEnabled ||
    (runtime.appleLoginEnabled && !inviteToken) ||
    passkeyNode ? (
      <StageSecondary divider={auth.oauth.divider} compactRow>
        <OauthButtons
          googleEnabled={runtime.googleLoginEnabled}
          appleEnabled={runtime.appleLoginEnabled && !inviteToken}
          callbackUrl={oauthCallbackUrl}
          attribution={oauthAttribution}
          labels={auth.oauth}
          onError={(code) => setFormError(auth.authError(code))}
        />
        {passkeyNode}
      </StageSecondary>
    ) : null;

  return (
    <AuthStage
      panelVariant={resolvedPanelVariant}
      trialDays={trialDays}
      siteHomeHref={siteHomeHref}
      privacyHref={privacyHref}
      phoneTitle={header.title}
    >
      <AuthStageHeader
        key={view}
        // The button that switched the view is gone, and the focus with it.
        focusOnMount={manualView !== null}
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
              passkeys={passkey.offered}
            />
            {secondaryGroup(passkeyButton)}
            {emailAvailable ? (
              <>
                {linkAsked ? <EmailLinkCheck link={link} /> : null}
                <button
                  type="button"
                  data-testid="login-use-link"
                  disabled={link.sending}
                  aria-busy={link.sending || undefined}
                  onClick={linkInstead}
                  className="auth-link auth-link--quiet auth-stage__next"
                >
                  {link.sending ? (
                    <Loader2 className="me-2 size-4 animate-spin" aria-hidden />
                  ) : null}
                  {t("linkInstead")}
                </button>
              </>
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
              passkeys={view === "link" && passkey.offered}
              onCard={waitingOnCard}
            />
            {waitingOnCard ? <AuthInboxOnCard link={link} /> : null}
            {/* One thing to do while the code is on its way. */}
            {view === "link"
              ? secondaryGroup(waitingOnCard ? null : passkeyButton)
              : null}
            <button
              type="button"
              data-testid="login-use-password"
              onClick={() => switchView("signin")}
              className="auth-link auth-link--quiet auth-stage__next"
            >
              {t("usePassword")}
            </button>
          </>
        ) : null}

        {(view === "signin" || view === "link") && effectiveShowSignUpLink ? (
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
      </div>
    </AuthStage>
  );
}
