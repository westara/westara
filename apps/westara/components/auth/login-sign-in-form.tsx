"use client";

import type { FormEvent } from "react";

import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  TurnstileField,
  type useTurnstile,
} from "@/components/auth/turnstile-field";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";

type LoginSignInFormProps = {
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  fieldErrors: Record<string, string>;
  submitting: boolean;
  onSubmit: (event: FormEvent) => void;
  onForgotPassword: () => void;
  showForgotPassword?: boolean;
  turnstile: ReturnType<typeof useTurnstile>;
  passkeys?: boolean;
};

export function LoginSignInForm({
  email,
  password,
  onEmailChange,
  onPasswordChange,
  showPassword,
  onToggleShowPassword,
  fieldErrors,
  submitting,
  onSubmit,
  onForgotPassword,
  showForgotPassword = true,
  turnstile,
  passkeys,
}: LoginSignInFormProps) {
  const auth = useAuthCopy();
  return (
    <form onSubmit={onSubmit} className="auth-stage__stack" noValidate>
      <StageEmailField
        id="signin-email"
        value={email}
        onChange={onEmailChange}
        error={fieldErrors.email}
        passkeys={passkeys}
      />
      <div className="auth-field">
        <LoginPasswordInput
          id="signin-password"
          label={auth.form.password}
          value={password}
          onChange={onPasswordChange}
          showPassword={showPassword}
          onToggleShowPassword={onToggleShowPassword}
          showLabel={auth.form.showPassword}
          hideLabel={auth.form.hidePassword}
          autoComplete="current-password"
          error={fieldErrors.password}
        />
        {/* After the field in the tab order, beside its label on screen. */}
        {showForgotPassword ? (
          <button
            type="button"
            onClick={onForgotPassword}
            className="auth-link auth-field__aside"
          >
            {auth.login.forgotPassword}
          </button>
        ) : null}
      </div>
      {/* Runs on page load, so the token is ready before the button. */}
      {turnstile.enabled ? (
        <TurnstileField
          key={`login-${turnstile.fieldKey}`}
          action={TURNSTILE_ACTIONS.login}
          mode={turnstile.mode}
          onTokenChange={turnstile.setToken}
          onReady={turnstile.setExecute}
        />
      ) : null}
      <StageButton type="submit" busy={submitting}>
        {auth.site.signIn}
      </StageButton>
    </form>
  );
}
