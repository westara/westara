"use client";

import { getSession, useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { AuthEmailCodeField } from "@/components/auth/auth-email-code-field";
import {
  AuthStageHeader,
  AuthStageNote,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { TurnstileField } from "@/components/auth/turnstile-field";
import { useDeployment } from "@/hooks/use-deployment";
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
  const { mode, passkeysEnabled } = useDeployment();
  const { sent, error } = link;
  useSignedInElsewhere(link, continueTo);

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
        {email ? (
          <AuthEmailCodeField
            email={email}
            callbackUrl={sent.callbackUrl}
            signup={sent.signup}
          />
        ) : null}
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
        {setsPassword || mode !== "saas" ? null : (
          <p className="auth-stage__fine" data-testid="inbox-no-password">
            {t(passkeysEnabled ? "noPassword" : "noPasswordNoPasskey")}
          </p>
        )}
        <InboxLinks link={link} addressLocked={addressLocked} />
        <EmailLinkCheck link={link} />
      </div>
    </div>
  );
}

/**
 * The same inbox step on the card that asked for the address (calm sign-up,
 * switched on in Ops). The caller keeps its title, buttons and email field, so
 * only the send button gives way to the code. The caller also shows
 * `link.error` in its own place.
 */
export function AuthInboxOnCard({ link }: { link: EmailLinkApi }) {
  const t = useTranslations("auth.stage.inbox");
  const { sent } = link;
  useSignedInElsewhere(link);

  if (!sent?.email) return null;
  return (
    <div className="auth-stage__swap auth-stage__on-card">
      <AuthEmailCodeField
        onCard
        email={sent.email}
        callbackUrl={sent.callbackUrl}
        signup={sent.signup}
      />
      <InboxLinks link={link} addressLocked />
      <p className="auth-stage__fine auth-stage__fine--tight">{t("spam")}</p>
      <EmailLinkCheck link={link} />
    </div>
  );
}

/** Take this tab into the app once the link was opened in another one. */
function useSignedInElsewhere(link: EmailLinkApi, continueTo?: string) {
  const { status, data } = useSession();
  const { sent } = link;
  const target = continueTo ?? sent?.callbackUrl;
  const hasUser = Boolean(data?.user?.id);

  // The link usually opens in a new tab. When the person comes back to this
  // one, take them into the app instead of leaving a dead end. A session
  // without a real user would only bounce to /login, so it does not count.
  useEffect(() => {
    if (status === "authenticated" && hasUser && target) {
      window.location.assign(target);
    }
  }, [status, hasUser, target]);

  // Global SessionProvider disables refetchOnWindowFocus to avoid focus storms;
  // re-check session specifically while waiting for a magic-link tab return.
  // Use getSession() rather than useSession().update() because NextAuth v4's
  // update() is a no-op while session is null (unauthenticated).
  useEffect(() => {
    if (!sent || !target || status === "authenticated") return;
    let checking = false;
    const navigateToTarget = () => {
      const resolved = new URL(target, window.location.origin).href;
      if (resolved === window.location.href) {
        window.location.reload();
      } else {
        window.location.assign(target);
      }
    };
    const onFocusOrVisible = () => {
      if (document.visibilityState !== "visible" || checking) return;
      checking = true;
      void getSession()
        .then((nextSession) => {
          if (nextSession?.user?.id) {
            navigateToTarget();
          }
        })
        .catch(() => {
          // Transient network error while returning to the tab; retry on next focus.
        })
        .finally(() => {
          checking = false;
        });
    };
    window.addEventListener("focus", onFocusOrVisible);
    document.addEventListener("visibilitychange", onFocusOrVisible);
    return () => {
      window.removeEventListener("focus", onFocusOrVisible);
      document.removeEventListener("visibilitychange", onFocusOrVisible);
    };
  }, [sent, status, target]);
}

/** Send it again, or correct the address. */
function InboxLinks({
  link,
  addressLocked,
}: {
  link: EmailLinkApi;
  addressLocked: boolean;
}) {
  const t = useTranslations("auth.stage.inbox");
  const { sent, sending, resendSeconds } = link;
  if (!sent?.email) {
    return (
      <button type="button" className="auth-link" onClick={link.restart}>
        {t("resend")}
      </button>
    );
  }
  const { email } = sent;
  return (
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
        <button type="button" className="auth-link" onClick={link.restart}>
          {t("changeEmail")}
        </button>
      )}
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
