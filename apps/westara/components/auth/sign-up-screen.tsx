"use client";

import { normalizeReferralCode } from "@captain/marketing-shared/referral-public-shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import {
  AuthInboxStep,
  EmailLinkCheck,
} from "@/components/auth/auth-inbox-step";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
} from "@/components/auth/auth-stage";
import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
} from "@/components/auth/password-requirements-checklist";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment, useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useEmailLink } from "@/hooks/use-email-link";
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
import { serializeEmailLinkSignup } from "@/lib/auth/email-link-handoff-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
import {
  firstUnmetPasswordRequirement,
  passwordRequirementsAllMet,
} from "@/lib/auth/password";
import {
  parseSignupAttribution,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import {
  householdInviteCallbackPath,
  householdInviteLoginHref,
  householdInviteTokenFromCallback,
  parseHouseholdInviteToken,
} from "@/lib/household/household-invite-auth-shared";
import {
  clearSignupIntent,
  writeSignupIntent,
} from "@/lib/onboarding/signup-intent-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type SignUpScreenProps = {
  /** Days of free Solo a new account gets. 0 hides the offer. */
  trialDays?: number;
  privacyHref?: string;
  siteHomeHref?: string;
  /** Invited mailbox — lock the email field to this address. */
  lockedEmail?: string;
  /** Live household invite token — closed-registration exception. */
  householdInviteToken?: string;
};

/**
 * SaaS: Google, or one email field and one button (emailed link).
 * Sovereign: password registration (works without outbound email delivery).
 */
export function SignUpScreen({
  trialDays = 0,
  privacyHref,
  siteHomeHref,
  lockedEmail,
  householdInviteToken,
}: SignUpScreenProps) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage.signUp");
  const recommend = useTranslations("pages.recommend");
  const runtime = useDeployment();
  const legal = useMarketingLegalHrefs();
  const showsLegal = useShowsWestaraLegal();
  const searchParams = useSearchParams();
  const link = useEmailLink({ surface: "sign-up" });

  const callbackPath = safeAuthCallbackPath(
    searchParams.get("callbackUrl"),
    "",
  );
  const inviteToken =
    parseHouseholdInviteToken(householdInviteToken) ||
    parseHouseholdInviteToken(searchParams.get("inviteToken")) ||
    householdInviteTokenFromCallback(callbackPath);
  const callbackUrl = inviteToken
    ? householdInviteCallbackPath(inviteToken)
    : callbackPath || "/bridge";
  const locked = normalizeAuthEmailParam(lockedEmail);
  const emailFromQuery = normalizeAuthEmailParam(searchParams.get("email"));
  const loginHref = inviteToken
    ? householdInviteLoginHref({
        token: inviteToken,
        email: locked || emailFromQuery,
      })
    : appendCallbackQuery("/login", callbackPath || undefined);

  const passwordFlow = runtime.mode === "sovereign";

  const [email, setEmail] = useState(locked || emailFromQuery);
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [emailError, setEmailError] = useState("");
  const referralFromLink = normalizeReferralCode(searchParams.get("ref")) ?? "";
  const [invitationCode, setInvitationCode] = useState(referralFromLink);
  const [codeOpen, setCodeOpen] = useState(Boolean(referralFromLink));
  const takesCode = runtime.mode === "saas" && !inviteToken;
  const code = takesCode ? invitationCode : "";

  // Drop stale chips from a previous abandoned sign-up on this browser.
  useEffect(() => {
    clearSignupIntent();
    trackAuthConversionEvent("auth.signup.view", { surface: "sign-up" });
    warmCredentialsCsrf();
  }, []);

  const attribution = signupAttributionToPayload(
    signupAttributionWithoutReferralCode(parseSignupAttribution(searchParams)),
  );

  async function onSubmitEmailLink(event: FormEvent) {
    event.preventDefault();
    setEmailError("");
    const parsed = auth.magicLinkSchema.safeParse({
      email: (locked || email).trim(),
    });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? "");
      return;
    }
    const address = parsed.data.email.toLowerCase();
    const ok = await link.send({
      email: address,
      callbackUrl,
      signup: serializeEmailLinkSignup({ attribution, invitationCode: code }),
    });
    if (!ok) return;
    // Bind the default focus so onboarding does not ask for it.
    writeSignupIntent({
      focusChosen: true,
      captainFocus: DEFAULT_CAPTAIN_FOCUS,
      email: address,
    });
    trackAuthConversionEvent("auth.signup.submit_success", {
      surface: "sign-up",
    });
  }

  async function onSubmitPassword(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = auth.signUpSchema.safeParse({
      displayName,
      email: (locked || email).trim(),
      password,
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

    const address = parsed.data.email.trim().toLowerCase();
    await withBusy(setSubmitting, async () => {
      try {
        await captainFetchJson("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: address,
            password: parsed.data.password,
            displayName: parsed.data.displayName.trim(),
            ...(inviteToken ? { householdInviteToken: inviteToken } : {}),
          }),
        });

        const outcome = await signInWithCredentials({
          email: address,
          password: parsed.data.password,
          callbackUrl,
          surface: "login",
        });

        if (!outcome.ok) {
          setFormError(auth.authError(outcome.errorCode));
          return;
        }

        navigateAfterCredentialsSignIn(callbackUrl);
      } catch (err) {
        setFormError(
          err instanceof CaptainFetchError && err.message.trim()
            ? err.message
            : auth.errors.couldNotCreateAccount,
        );
      }
    });
  }

  const nameErrorId = fieldErrors.displayName ? "signup-name-error" : undefined;

  return (
    <AuthStage
      trialDays={inviteToken ? 0 : trialDays}
      siteHomeHref={siteHomeHref}
      privacyHref={privacyHref}
      termsInForm={!link.sent}
    >
      {link.sent ? (
        <AuthInboxStep link={link} addressLocked={Boolean(locked)} />
      ) : (
        <>
          <AuthStageHeader
            title={auth.signUp.title}
            sub={passwordFlow ? auth.login.cardSubtitleRegister : t("sub")}
          />
          <div className="auth-stage__body">
            {formError || link.error ? (
              <AuthStageNote tone="error">
                {formError ?? link.error}
              </AuthStageNote>
            ) : null}
            <OauthButtons
              googleEnabled={runtime.googleLoginEnabled}
              appleEnabled={runtime.appleLoginEnabled && !inviteToken}
              callbackUrl={callbackUrl}
              attribution={attribution}
              referralCode={code || null}
              labels={auth.oauth}
              onError={(errorCode) => link.setError(auth.authError(errorCode))}
            />
            {passwordFlow ? (
              <form
                onSubmit={(event) => void onSubmitPassword(event)}
                className="auth-stage__stack"
                noValidate
              >
                <div className="auth-field">
                  <label htmlFor="signup-name">{auth.form.displayName}</label>
                  <Input
                    id="signup-name"
                    autoComplete="name"
                    className="auth-conversion-input"
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder={auth.form.namePlaceholder}
                    aria-invalid={fieldErrors.displayName ? true : undefined}
                    aria-describedby={nameErrorId}
                  />
                  <AuthFieldError id={nameErrorId}>
                    {fieldErrors.displayName}
                  </AuthFieldError>
                </div>
                <StageEmailField
                  id="signup-email"
                  value={email}
                  onChange={setEmail}
                  error={fieldErrors.email}
                  readOnly={Boolean(locked)}
                />
                <LoginPasswordInput
                  id="signup-password"
                  label={auth.form.password}
                  value={password}
                  onChange={setPassword}
                  showPassword={showPassword}
                  onToggleShowPassword={() => setShowPassword((v) => !v)}
                  showLabel={auth.form.showPassword}
                  hideLabel={auth.form.hidePassword}
                  autoComplete="new-password"
                  error={fieldErrors.password}
                  describedBy={
                    password ? PASSWORD_REQUIREMENTS_LIST_ID : undefined
                  }
                />
                <PasswordRequirementsChecklist
                  password={password}
                  email={locked || email}
                  ariaLabel={auth.form.passwordReqsAria}
                  labels={auth.form.passwordReqs}
                />
                <StageButton
                  type="submit"
                  busy={submitting}
                  disabled={
                    password.length > 0 &&
                    !passwordRequirementsAllMet(password, {
                      email: locked || email,
                    })
                  }
                >
                  {auth.login.createAccount}
                </StageButton>
              </form>
            ) : (
              <form
                onSubmit={(event) => void onSubmitEmailLink(event)}
                className="auth-stage__stack"
                noValidate
              >
                <StageEmailField
                  id="signup-email"
                  value={email}
                  onChange={setEmail}
                  error={emailError}
                  readOnly={Boolean(locked)}
                />
                {takesCode && codeOpen ? (
                  <div className="auth-field">
                    <label htmlFor="signup-invitation-code">
                      {recommend("inviteLabel")}
                    </label>
                    <Input
                      id="signup-invitation-code"
                      className="auth-conversion-input"
                      value={invitationCode}
                      maxLength={8}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={(event) =>
                        setInvitationCode(event.target.value.toUpperCase())
                      }
                      aria-describedby="signup-invitation-hint"
                    />
                    <p
                      id="signup-invitation-hint"
                      className="auth-stage__fine auth-stage__fine--tight"
                    >
                      {recommend("inviteHint")}
                    </p>
                  </div>
                ) : null}
                <EmailLinkCheck link={link} />
                <StageButton type="submit" busy={link.sending}>
                  {auth.site.headerCta}
                </StageButton>
              </form>
            )}
            {showsLegal ? (
              <p className="auth-stage__fine">
                {t.rich("terms", {
                  terms: (chunks) => (
                    <AuthLegalLink href={legal.termsHref}>
                      {chunks}
                    </AuthLegalLink>
                  ),
                  privacy: (chunks) => (
                    <AuthLegalLink href={privacyHref ?? legal.privacyHref}>
                      {chunks}
                    </AuthLegalLink>
                  ),
                })}
              </p>
            ) : null}
            <p className="auth-stage__switch">
              {auth.signUp.alreadyHaveAccount}{" "}
              <Link href={loginHref} className="auth-link">
                {auth.site.signIn}
              </Link>
            </p>
            {takesCode && !codeOpen ? (
              <button
                type="button"
                className="auth-link auth-link--quiet"
                onClick={() => setCodeOpen(true)}
              >
                {t("inviteCode")}
              </button>
            ) : null}
          </div>
        </>
      )}
    </AuthStage>
  );
}
