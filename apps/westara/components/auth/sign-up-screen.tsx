"use client";

import { normalizeReferralCode } from "@captain/marketing-shared/referral-public-shared";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";

import {
  AuthInboxOnCard,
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
  StageSecondary,
} from "@/components/auth/auth-stage-controls";
import { OauthButtons } from "@/components/auth/oauth-buttons";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { useDeployment, useShowsWestaraLegal } from "@/hooks/use-deployment";
import { useEmailLink } from "@/hooks/use-email-link";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import {
  appendCallbackQuery,
  safeAuthCallbackPath,
} from "@/lib/auth/auth-callback-shared";
import { warmCredentialsCsrf } from "@/lib/auth/auth-credentials-signin-client";
import type { AuthPanelVariant } from "@/lib/auth/auth-panel-variant-shared";
import { serializeEmailLinkSignup } from "@/lib/auth/email-link-handoff-shared";
import { normalizeAuthEmailParam } from "@/lib/auth/email-verification-shared";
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

type SignUpScreenProps = {
  /** Days of free Solo a new account gets. 0 hides the offer. */
  trialDays?: number;
  panelVariant?: AuthPanelVariant;
  privacyHref?: string;
  siteHomeHref?: string;
  /** Invited mailbox — lock the email field to this address. */
  lockedEmail?: string;
  /** Live household invite token — closed-registration exception. */
  householdInviteToken?: string;
};

/**
 * SaaS sign-up: one email field and one button (emailed link), or Google /
 * Apple below it. `/sign-up` returns 404 on self-hosted installs, so no
 * password registration branch is rendered here.
 */
export function SignUpScreen({
  trialDays = 0,
  panelVariant,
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

  const [email, setEmail] = useState(locked || emailFromQuery);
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

  const fromLink = parseSignupAttribution(searchParams);
  const attribution = signupAttributionToPayload(
    signupAttributionWithoutReferralCode(fromLink),
  );
  const offerDays = inviteToken ? 0 : trialDays;
  const showFamilyNote = offerDays > 0 && fromLink.plan === "family";

  // Calm sign-up (Ops switch): the code field opens on this card.
  const calm = runtime.calmOnboardingEnabled === true;
  const waiting = calm && Boolean(link.sent?.email);
  const showsForm = !link.sent || waiting;
  const terms = showsLegal
    ? t.rich("terms", {
        terms: (chunks) => (
          <AuthLegalLink href={legal.termsHref}>{chunks}</AuthLegalLink>
        ),
        privacy: (chunks) => (
          <AuthLegalLink href={privacyHref ?? legal.privacyHref}>
            {chunks}
          </AuthLegalLink>
        ),
        privacyRow: (chunks) =>
          calm ? (
            <span className="auth-stage__legal-row">{chunks}</span>
          ) : (
            chunks
          ),
      })
    : null;

  async function onSubmitEmailLink(event: FormEvent) {
    event.preventDefault();
    // Return in the locked address must not send another letter.
    if (waiting) return;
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

  const resolvedPanelVariant: AuthPanelVariant =
    inviteToken && panelVariant === "signupOffer"
      ? "brand"
      : (panelVariant ?? (offerDays > 0 ? "signupOffer" : "brand"));

  return (
    <AuthStage
      trialDays={offerDays}
      panelVariant={resolvedPanelVariant}
      siteHomeHref={siteHomeHref}
      privacyHref={privacyHref}
      termsInForm={showsForm}
    >
      {link.sent && !waiting ? (
        <AuthInboxStep link={link} addressLocked={Boolean(locked)} />
      ) : (
        <>
          <AuthStageHeader title={auth.signUp.title} sub={t("sub")} />
          {showFamilyNote ? (
            <p className="auth-stage__plan-note">{t("familyNote")}</p>
          ) : null}
          <div className="auth-stage__body">
            {link.error ? (
              <AuthStageNote tone="error">{link.error}</AuthStageNote>
            ) : null}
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
                readOnly={waiting || Boolean(locked)}
                onChangeAddress={waiting && !locked ? link.restart : undefined}
              />
              {takesCode && codeOpen && !waiting ? (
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
              {waiting ? null : (
                <>
                  <EmailLinkCheck link={link} />
                  <StageButton type="submit" busy={link.sending}>
                    {auth.site.headerCta}
                  </StageButton>
                </>
              )}
            </form>
            {waiting ? <AuthInboxOnCard link={link} /> : null}
            {runtime.googleLoginEnabled ||
            (runtime.appleLoginEnabled && !inviteToken) ? (
              <StageSecondary divider={auth.oauth.divider} compactRow>
                <OauthButtons
                  googleEnabled={runtime.googleLoginEnabled}
                  appleEnabled={runtime.appleLoginEnabled && !inviteToken}
                  callbackUrl={callbackUrl}
                  attribution={attribution}
                  referralCode={code || null}
                  labels={auth.oauth}
                  onError={(errorCode) =>
                    link.setError(auth.authError(errorCode))
                  }
                />
              </StageSecondary>
            ) : null}
            {terms ? <p className="auth-stage__fine">{terms}</p> : null}
            <p className="auth-stage__switch">
              {auth.signUp.alreadyHaveAccount}{" "}
              <Link href={loginHref} className="auth-link">
                {auth.site.signIn}
              </Link>
            </p>
            {takesCode && !codeOpen && !waiting ? (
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
