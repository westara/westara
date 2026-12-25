"use client";

import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import {
  AuthStageHeader,
  AuthStageNote,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { TurnstileField } from "@/components/auth/turnstile-field";
import type { EmailLinkApi } from "@/hooks/use-email-link";
import { mailProviderForEmail } from "@/lib/auth/mail-provider-shared";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";

type AuthInboxStepProps = {
  link: EmailLinkApi;
  /** Forgot password: say what happens after the click. */
  setsPassword?: boolean;
  /** Address comes from an invite and cannot be changed. */
  addressLocked?: boolean;
  /** Where this tab goes once the link was opened in another one. */
  continueTo?: string;
};

/**
 * "Check your inbox". One owner for sign-up, login, forgot password, invites.
 *
 * The full address is shown: the person just typed it, and a typo here is the
 * most common reason why no mail arrives.
 */
export function AuthInboxStep({
  link,
  setsPassword = false,
  addressLocked = false,
  continueTo,
}: AuthInboxStepProps) {
  const t = useTranslations("auth.stage.inbox");
  const { status, update } = useSession();
  const { sent, sending, error, resendSeconds } = link;
  const target = continueTo ?? sent?.callbackUrl;

  // The link usually opens in a new tab. When the person comes back to this
  // one, take them into the app instead of leaving a dead end.
  useEffect(() => {
    if (status === "authenticated" && target) window.location.assign(target);
  }, [status, target]);

  // Global SessionProvider disables refetchOnWindowFocus to avoid focus storms;
  // re-check session specifically while waiting for a magic-link tab return.
  useEffect(() => {
    if (!sent || !target || status === "authenticated") return;
    const onFocusOrVisible = () => {
      if (document.visibilityState === "visible") {
        void update();
      }
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [sent, status, target, update]);

  if (!sent) return null;
  const provider = mailProviderForEmail(sent.email);
  const { email } = sent;

  return (
    <div className="auth-stage__swap">
      <AuthStageHeader
        focusOnMount
        title={t.rich("title", stageEmphasis)}
        sub={setsPassword ? `${t("sent")} ${t("setPassword")}` : t("sent")}
      />
      {email ? <p className="auth-stage__address">{email}</p> : null}
      <div className="auth-stage__body">
        {error ? <AuthStageNote tone="error">{error}</AuthStageNote> : null}
        {provider ? (
          <a
            href={provider.href}
            target="_blank"
            rel="noopener noreferrer"
            className="auth-btn auth-btn--main auth-stage__provider"
          >
            {t("openProvider", { provider: provider.name })}
          </a>
        ) : null}
        <p className="auth-stage__fine">{t("spam")}</p>
        {email ? (
          <div className="auth-stage__links">
            <button
              type="button"
              className="auth-link"
              disabled={sending || resendSeconds > 0}
              onClick={() => void link.send({ ...sent, email })}
            >
              {resendSeconds > 0
                ? t("resendIn", { seconds: resendSeconds })
                : t("resend")}
            </button>
            {addressLocked ? null : (
              <button
                type="button"
                className="auth-link"
                onClick={link.restart}
              >
                {t("changeEmail")}
              </button>
            )}
          </div>
        ) : (
          <button type="button" className="auth-link" onClick={link.restart}>
            {t("resend")}
          </button>
        )}
        <EmailLinkCheck link={link} />
      </div>
    </div>
  );
}

/** Bot check for emailed links. Silent unless a person has to act. */
export function EmailLinkCheck({ link }: { link: EmailLinkApi }) {
  const { turnstile } = link;
  if (!turnstile.enabled) return null;
  return (
    <TurnstileField
      key={`email-link-${turnstile.fieldKey}`}
      action={TURNSTILE_ACTIONS.magicLink}
      mode={turnstile.mode}
      onTokenChange={turnstile.setToken}
      onReady={turnstile.setExecute}
    />
  );
}
