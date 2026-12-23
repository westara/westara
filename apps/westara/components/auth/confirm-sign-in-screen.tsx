"use client";

import { useTranslations } from "next-intl";

import {
  AuthStage,
  AuthStageHeader,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { useAuthCopy } from "@/hooks/use-auth-copy";

type ConfirmSignInScreenProps = {
  email?: string;
  signInHref?: string | null;
  /** The link opens a new account. Copy only. */
  newAccount?: boolean;
  /** Where to ask for a new link when this one is incomplete. */
  retryHref: string;
  siteHomeHref?: string;
  privacyHref?: string;
};

/**
 * One button between the mail and the app, because mail scanners open links
 * and would use up the one-time token. The browser that asked for the link
 * never sees this page (see `email-link-browser.ts`).
 */
export function ConfirmSignInScreen({
  email,
  signInHref,
  newAccount = false,
  retryHref,
  siteHomeHref,
  privacyHref,
}: ConfirmSignInScreenProps) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage");

  if (!email || !signInHref) {
    return (
      <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
        <AuthStageHeader
          title={t.rich("confirm.invalidTitle", stageEmphasis)}
          sub={auth.authError("Verification")}
        />
        <div className="auth-stage__body">
          <a href={retryHref} className="auth-btn auth-btn--main">
            {t("confirm.newLink")}
          </a>
        </div>
      </AuthStage>
    );
  }

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader
        title={t.rich(
          newAccount ? "confirm.newTitle" : "login.title",
          stageEmphasis,
        )}
      />
      <p className="auth-stage__address">{email}</p>
      <div className="auth-stage__body">
        <a href={signInHref} className="auth-btn auth-btn--main">
          {newAccount ? t("confirm.newCta") : auth.site.signIn}
        </a>
      </div>
    </AuthStage>
  );
}
