"use client";

import { normalizeReferralCode } from "@captain/marketing-shared/referral-public-shared";
import { Loader2, Mail } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthConversionProductPanel } from "@/components/auth/auth-conversion-product-panel";
import { AuthFieldError } from "@/components/auth/auth-field-error";
import { AuthAlert } from "@/components/auth/auth-flow-shell";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
} from "@/components/auth/password-requirements-checklist";
import {
  TurnstileField,
  useTurnstile,
} from "@/components/auth/turnstile-field";
import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";
import { ContractActionInlineLinks } from "@/components/legal/contract-action-links";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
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
import { warmCredentialsCsrf } from "@/lib/auth/auth-credentials-signin-client";
import {
  clearEmailVerifiedAck,
  normalizeAuthEmailParam,
  writeDevVerifyPathToStorage,
} from "@/lib/auth/email-verification-shared";
import {
  firstUnmetPasswordRequirement,
  passwordRequirementsAllMet,
} from "@/lib/auth/password";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import {
  AUTH_SECONDARY_ACTION_ROW_CLASS,
  AUTH_TEXT_LINK_GOLD_CLASS,
} from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import {
  parseSignupAttribution,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";
import { NOTES_CHECKBOX_TEXT_KEY } from "@/lib/captain/comms/email-notes-checkbox-shared";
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
import { cn } from "@/lib/utils";

type SignUpScreenProps = {
  privacyHref?: string;
  siteHomeHref?: string;
  /** Invited mailbox — lock the email field to this address. */
  lockedEmail?: string;
  /** Live household invite token — closed-registration exception. */
  householdInviteToken?: string;
};

export function SignUpScreen({
  privacyHref,
  siteHomeHref,
  lockedEmail,
  householdInviteToken,
}: SignUpScreenProps) {
  const auth = useAuthCopy();
  const recommend = useTranslations("pages.recommend");
  const runtime = useDeployment();
  const router = useRouter();
  const searchParams = useSearchParams();
  const callbackUrl = safeAuthCallbackPath(searchParams.get("callbackUrl"), "");
  const inviteToken =
    parseHouseholdInviteToken(householdInviteToken) ||
    parseHouseholdInviteToken(searchParams.get("inviteToken")) ||
    householdInviteTokenFromCallback(callbackUrl);
  const locked = normalizeAuthEmailParam(lockedEmail);
  const emailFromQuery = normalizeAuthEmailParam(searchParams.get("email"));
  const loginHref = inviteToken
    ? householdInviteLoginHref({
        token: inviteToken,
        email: locked || emailFromQuery,
      })
    : appendCallbackQuery("/login", callbackUrl || undefined);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState(locked || emailFromQuery);
  const [password, setPassword] = useState("");
  const [notesConsent, setNotesConsent] = useState(false);
  const showInvitationCode = runtime.mode === "saas" && !inviteToken;
  const [invitationCode, setInvitationCode] = useState(
    () => normalizeReferralCode(searchParams.get("ref")) ?? "",
  );
  // Eager interaction-only — token ready before CTA (same as login).
  const turnstile = useTurnstile(TURNSTILE_ACTIONS.register);

  // Drop stale chips from a previous abandoned sign-up on this browser.
  useEffect(() => {
    clearSignupIntent();
    trackAuthConversionEvent("auth.signup.view", { surface: "sign-up" });
    warmCredentialsCsrf();
  }, []);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = auth.signUpSchema.safeParse({
      email: locked || email,
      password,
      displayName,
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

    // Match server policy (common / email-derived) — not only Zod min length.
    const unmet = firstUnmetPasswordRequirement(parsed.data.password, {
      email: parsed.data.email,
    });
    if (unmet) {
      setFieldErrors({ password: auth.form.passwordReqs[unmet] });
      return;
    }

    const turnstileToken = turnstile.getToken();
    if (turnstile.enabled && !turnstileToken) {
      setFormError(auth.errors.turnstileRequired);
      turnstile.reset();
      return;
    }

    await withBusy(setSubmitting, async () => {
      try {
        const data = await captainFetchJson<{
          requiresVerification?: boolean;
          email?: string;
          /** Development only — tokenized path when email links point at localhost. */
          devVerifyPath?: string;
        }>("/api/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: (locked || parsed.data.email).trim().toLowerCase(),
            password: parsed.data.password,
            displayName: parsed.data.displayName.trim(),
            turnstileToken: turnstileToken || undefined,
            householdInviteToken: inviteToken || undefined,
            // All by default. Focus is a Profile preference, not a signup gate.
            captainFocus: DEFAULT_CAPTAIN_FOCUS,
            productNotesConsent: notesConsent || undefined,
            ...(notesConsent
              ? { notesConsentTextKey: NOTES_CHECKBOX_TEXT_KEY }
              : {}),
            invitationCode:
              showInvitationCode && invitationCode ? invitationCode : undefined,
            attribution: signupAttributionToPayload(
              signupAttributionWithoutReferralCode(
                parseSignupAttribution(searchParams),
              ),
            ),
          }),
        });

        const registeredEmail = (data.email ?? parsed.data.email)
          .trim()
          .toLowerCase();
        // Bind default focus so verify → onboarding can skip re-asking.
        if (registeredEmail) {
          writeSignupIntent({
            focusChosen: true,
            captainFocus: DEFAULT_CAPTAIN_FOCUS,
            email: registeredEmail,
          });
        } else {
          clearSignupIntent();
        }

        trackAuthConversionEvent("auth.signup.submit_success", {
          surface: "sign-up",
        });

        if (data.requiresVerification) {
          // New signup must not inherit a prior same-tab "verified" ack
          // (e.g. re-register after tenant wipe) or the verify screen skips resend.
          clearEmailVerifiedAck();
          // Local DX: email CTAs use NEXTAUTH_URL (localhost) and often never open.
          // Stash the same tokenized path so the verify screen can offer a
          // same-machine confirm button (never returned in production).
          writeDevVerifyPathToStorage(
            typeof data.devVerifyPath === "string" ? data.devVerifyPath : null,
          );

          const verifyPath = `/verify-email?email=${encodeURIComponent(registeredEmail || parsed.data.email.trim().toLowerCase())}`;
          router.push(
            appendCallbackQuery(verifyPath, callbackUrl || undefined),
          );
          return;
        }

        router.push(
          appendCallbackQuery("/login?registered=1", callbackUrl || undefined),
        );
      } catch (err) {
        setFormError(
          err instanceof CaptainFetchError && err.message.trim()
            ? err.message
            : auth.errors.couldNotCreateAccount,
        );
        turnstile.reset();
        trackAuthConversionEvent("auth.signup.submit_error", {
          surface: "sign-up",
        });
      }
    });
  }

  const legal = useMarketingLegalHrefs();
  const privacyLink = privacyHref ?? legal.privacyHref;

  return (
    <AuthMarketingPageShell
      activePage="sign-up"
      showSignUp
      mutedBackground
      siteHomeHref={siteHomeHref}
    >
      <div className="auth-conversion marketing-hero-enter">
        <AuthConversionProductPanel variant="sign-up" />

        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">
            <AuthConversionFormHeader
              title={auth.signUp.title}
              subtitle={auth.marketingSignUp.subtitle}
            />

            <div className="auth-conversion-card">
              {formError ? (
                <div className="mb-4">
                  <AuthAlert>{formError}</AuthAlert>
                </div>
              ) : null}

              <form onSubmit={onSubmit} className="space-y-4" noValidate>
                <div className="space-y-2">
                  <Label htmlFor="signup-name">{auth.form.displayName}</Label>
                  <Input
                    id="signup-name"
                    autoComplete="name"
                    placeholder={auth.form.namePlaceholder}
                    className="auth-conversion-input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    aria-invalid={fieldErrors.displayName ? true : undefined}
                    aria-describedby={
                      fieldErrors.displayName ? "signup-name-error" : undefined
                    }
                  />
                  <AuthFieldError id="signup-name-error">
                    {fieldErrors.displayName}
                  </AuthFieldError>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-email">{auth.form.email}</Label>
                  <div className="relative">
                    <Mail
                      className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                      aria-hidden
                    />
                    <Input
                      id="signup-email"
                      type="email"
                      autoComplete="email"
                      placeholder={auth.form.emailPlaceholder}
                      className="auth-conversion-input pl-10"
                      value={email}
                      readOnly={Boolean(locked)}
                      aria-readonly={locked ? true : undefined}
                      onChange={(e) => {
                        if (locked) return;
                        setEmail(e.target.value);
                      }}
                      aria-invalid={fieldErrors.email ? true : undefined}
                      aria-describedby={
                        fieldErrors.email
                          ? "signup-email-error"
                          : locked
                            ? "signup-email-locked"
                            : undefined
                      }
                    />
                  </div>
                  <AuthFieldError id="signup-email-error">
                    {fieldErrors.email}
                  </AuthFieldError>
                  {locked && !fieldErrors.email ? (
                    <p
                      id="signup-email-locked"
                      className="captain-type-meta text-muted-foreground"
                    >
                      {auth.householdInvite.emailLockedHint(locked)}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="signup-password">{auth.form.password}</Label>
                  <PasswordInput
                    id="signup-password"
                    autoComplete="new-password"
                    placeholder={auth.form.passwordMinPlaceholder}
                    className="auth-conversion-input"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    aria-invalid={fieldErrors.password ? true : undefined}
                    aria-describedby={
                      [
                        fieldErrors.password ? "signup-password-error" : null,
                        password ? PASSWORD_REQUIREMENTS_LIST_ID : null,
                      ]
                        .filter(Boolean)
                        .join(" ") || undefined
                    }
                    showLabel={auth.form.showPassword}
                    hideLabel={auth.form.hidePassword}
                  />
                  <AuthFieldError id="signup-password-error">
                    {fieldErrors.password}
                  </AuthFieldError>
                  <PasswordRequirementsChecklist
                    password={password}
                    email={email}
                    ariaLabel={auth.form.passwordReqsAria}
                    labels={auth.form.passwordReqs}
                  />
                </div>

                {turnstile.enabled ? (
                  <TurnstileField
                    key={`signup-${turnstile.fieldKey}`}
                    action={TURNSTILE_ACTIONS.register}
                    mode={turnstile.mode}
                    onTokenChange={turnstile.setToken}
                    onReady={turnstile.setExecute}
                  />
                ) : null}

                {showInvitationCode ? (
                  <div className="space-y-2">
                    <Label htmlFor="signup-invitation-code">
                      {recommend("inviteLabel")}
                    </Label>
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
                      className="captain-type-meta text-muted-foreground"
                    >
                      {recommend("inviteHint")}
                    </p>
                  </div>
                ) : null}

                <NotesConsentCheckbox
                  id="signup-notes-consent"
                  checked={notesConsent}
                  onCheckedChange={setNotesConsent}
                  privacyHref={privacyLink}
                />

                <Button
                  type="submit"
                  disabled={
                    submitting ||
                    !turnstile.ready ||
                    (password.length > 0 &&
                      !passwordRequirementsAllMet(password, { email }))
                  }
                  className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                      {auth.login.creatingAccount}
                    </>
                  ) : (
                    auth.login.createAccount
                  )}
                </Button>
              </form>

              <OauthButtons
                googleEnabled={runtime.googleLoginEnabled}
                appleEnabled={runtime.appleLoginEnabled && !inviteToken}
                callbackUrl={
                  inviteToken
                    ? householdInviteCallbackPath(inviteToken)
                    : callbackUrl || "/bridge"
                }
                attribution={signupAttributionToPayload(
                  signupAttributionWithoutReferralCode(
                    parseSignupAttribution(searchParams),
                  ),
                )}
                referralCode={
                  showInvitationCode && invitationCode ? invitationCode : null
                }
                labels={auth.oauth}
                onError={(code) => setFormError(auth.authError(code))}
                className="mt-4"
              />

              <p className={AUTH_SECONDARY_ACTION_ROW_CLASS}>
                {auth.signUp.alreadyHaveAccount}{" "}
                <Link href={loginHref} className={AUTH_TEXT_LINK_GOLD_CLASS}>
                  {auth.site.signIn}
                </Link>
              </p>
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
