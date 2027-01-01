"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  AuthStage,
  AuthStageHeader,
  AuthStageNote,
  stageEmphasis,
} from "@/components/auth/auth-stage";
import { StageButton } from "@/components/auth/auth-stage-controls";
import { ConfirmWithPasswordForm } from "@/components/auth/confirm-with-password-form";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  type ConfirmEmailResult,
  postConfirmEmail,
} from "@/lib/auth/confirm-email-client";
import { buildLoginWithEmailPath } from "@/lib/auth/email-verification-shared";
import { signOutCaptain } from "@/lib/auth/sign-out-client";
import { withBusy } from "@/lib/react/with-busy-shared";

const SECURITY_PATH = "/settings/security";

export type ConfirmEmailChangeState =
  /** This browser is signed in to the account: one tap. */
  | "confirm"
  /** Signed out here: the password shows whose account it is. */
  | "password"
  /** Signed out, and the account has no password. */
  | "sign-in"
  | "done"
  | "invalid";

export function ConfirmEmailChangeScreen({
  initial,
  email,
  token,
  hasPassword,
  signedIn,
  otherAccount,
  privacyHref,
  siteHomeHref,
}: {
  initial: ConfirmEmailChangeState;
  email: string;
  token: string;
  hasPassword: boolean;
  signedIn: boolean;
  /** Somebody else is signed in here: they are signed out first. */
  otherAccount: boolean;
  privacyHref?: string;
  siteHomeHref?: string;
}) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage.confirmEmail");
  const tLink = useTranslations("auth.stage.confirm");
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(password?: string): Promise<ConfirmEmailResult> {
    setNote(null);
    const result = await postConfirmEmail("/api/auth/confirm-email", {
      token,
      ...(password ? { password } : {}),
    });
    if (result === "link") setState("invalid");
    if (result === "taken") setNote(t("taken"));
    if (result === "wait") setNote(auth.errors.rateLimited);
    if (result === "failed") setNote(auth.errors.configuration);
    return result;
  }

  async function confirmSignedIn() {
    await withBusy(setBusy, async () => {
      const result = await send();
      if (result === "ok") setState("done");
      // Signed out meanwhile: ask for the password instead.
      if (result === "wrong_password") {
        setState(hasPassword ? "password" : "sign-in");
      }
    });
  }

  /** Any way in counts. Afterwards this page asks for one tap. */
  async function signInFirst() {
    const back = `/confirm-email?token=${encodeURIComponent(token)}`;
    const login = `/login?callbackUrl=${encodeURIComponent(back)}`;
    await withBusy(setBusy, async () => {
      if (otherAccount) await signOutCaptain({ callbackUrl: login });
      else router.push(login);
    });
  }

  const title =
    state === "invalid"
      ? tLink.rich("invalidTitle", stageEmphasis)
      : state === "done"
        ? t.rich("doneTitle", stageEmphasis)
        : t.rich("changeTitle", stageEmphasis);
  const sub = {
    confirm: t("changeSub"),
    password: t("changePasswordSub"),
    "sign-in": t("signInFirstSub"),
    done: t("doneSub"),
    invalid: t("invalidSub"),
  }[state];

  return (
    <AuthStage siteHomeHref={siteHomeHref} privacyHref={privacyHref}>
      <AuthStageHeader
        key={state}
        title={title}
        sub={sub}
        focusOnMount={state !== initial}
      />
      {state === "confirm" || state === "done" || state === "sign-in" ? (
        <p className="auth-stage__address">{email}</p>
      ) : null}
      <div className="auth-stage__body">
        {note ? <AuthStageNote tone="error">{note}</AuthStageNote> : null}
        {state === "confirm" ? (
          <StageButton busy={busy} onClick={() => void confirmSignedIn()}>
            {t("changeCta")}
          </StageButton>
        ) : null}
        {state === "password" ? (
          <ConfirmWithPasswordForm
            email={email}
            callbackUrl={SECURITY_PATH}
            confirm={async (password) => {
              const result = await send(password);
              if (result === "ok") return null;
              return result === "wrong_password"
                ? { field: t("wrongPassword") }
                : {};
            }}
            onConfirmed={() => setState("done")}
          />
        ) : null}
        {state === "sign-in" ? (
          <StageButton busy={busy} onClick={() => void signInFirst()}>
            {auth.site.signIn}
          </StageButton>
        ) : null}
        {state === "password" ? (
          <button
            type="button"
            className="auth-link"
            disabled={busy}
            onClick={() => void signInFirst()}
          >
            {t("otherWay")}
          </button>
        ) : null}
        {state === "done" || state === "invalid" ? (
          <Link
            href={
              signedIn
                ? SECURITY_PATH
                : state === "done"
                  ? buildLoginWithEmailPath(email)
                  : `/login?callbackUrl=${encodeURIComponent(SECURITY_PATH)}`
            }
            className="auth-btn auth-btn--main"
          >
            {signedIn ? t("toSecurity") : auth.site.signIn}
          </Link>
        ) : null}
      </div>
    </AuthStage>
  );
}
