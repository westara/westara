"use client";

import { useTranslations } from "next-intl";
import { type FormEvent, useEffect, useState } from "react";

import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  TurnstileField,
  useTurnstile,
} from "@/components/auth/turnstile-field";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import {
  navigateAfterCredentialsSignIn,
  signInWithCredentials,
  warmCredentialsCsrf,
} from "@/lib/auth/auth-credentials-signin-client";
import { rememberPasswordLoginPreference } from "@/lib/auth/login-view-preference-client";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

/**
 * Confirm an address with the account's password and sign in with the same
 * tap. The address is a read-only field, so a password manager can fill in.
 */
export function ConfirmWithPasswordForm({
  email,
  callbackUrl,
  confirm,
  onConfirmed,
}: {
  email: string;
  callbackUrl: string;
  /** Resolves to a text for the password field, or null when it worked. */
  confirm: (password: string) => Promise<ConfirmFailure | null>;
  /** Confirmed, but not signed in: the page offers the sign-in page. */
  onConfirmed: () => void;
}) {
  const auth = useAuthCopy();
  const t = useTranslations("auth.stage.confirmEmail");
  const turnstile = useTurnstile(TURNSTILE_ACTIONS.login);
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => warmCredentialsCsrf(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setError(password ? undefined : t("passwordMissing"));
    if (!password) return;
    await withBusy(setBusy, async () => {
      const failure = await confirm(password);
      if (failure) {
        setError(failure.field);
        return;
      }
      const turnstileToken = await turnstile.waitForToken().catch(() => "");
      const signedIn = await signInWithCredentials({
        email,
        password,
        turnstileToken: turnstileToken || undefined,
        callbackUrl,
        surface: "verify-email",
      }).catch(() => null);
      if (!signedIn?.ok) {
        onConfirmed();
        return;
      }
      rememberPasswordLoginPreference();
      navigateAfterCredentialsSignIn(callbackUrl);
    });
  }

  return (
    <form
      onSubmit={(event) => void submit(event)}
      className="auth-stage__stack"
      noValidate
    >
      <StageEmailField
        id="confirm-email"
        value={email}
        onChange={() => undefined}
        readOnly
      />
      <LoginPasswordInput
        id="confirm-password"
        label={auth.form.password}
        value={password}
        onChange={setPassword}
        showPassword={visible}
        onToggleShowPassword={() => setVisible((v) => !v)}
        showLabel={auth.form.showPassword}
        hideLabel={auth.form.hidePassword}
        autoComplete="current-password"
        error={error}
      />
      {turnstile.enabled ? (
        <TurnstileField
          key={`confirm-${turnstile.fieldKey}`}
          action={TURNSTILE_ACTIONS.login}
          mode={turnstile.mode}
          onTokenChange={turnstile.setToken}
          onReady={turnstile.setExecute}
        />
      ) : null}
      <StageButton type="submit" busy={busy}>
        {t("confirmAndSignIn")}
      </StageButton>
    </form>
  );
}

/** `field` belongs under the password. Without it the page shows its own note. */
export type ConfirmFailure = { field?: string };
