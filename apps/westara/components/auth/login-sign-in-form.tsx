"use client";

import { Loader2, Mail } from "lucide-react";
import type { FormEvent } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { AuthLegalLink } from "@/components/auth/auth-legal-link";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  TurnstileField,
  type useTurnstile,
} from "@/components/auth/turnstile-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { AUTH_TEXT_LINK_BUTTON_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type TurnstileApi = ReturnType<typeof useTurnstile>;

type LoginSignInFormProps = {
  email: string;
  password: string;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  fieldErrors: Record<string, string>;
  submitting: boolean;
  onSubmit: (e: FormEvent) => void;
  onForgotPassword: () => void;
  labels: {
    email: string;
    emailPlaceholder: string;
    password: string;
    passwordPlaceholder: string;
    showPassword: string;
    hidePassword: string;
    forgotPassword: string;
    submit: string;
    submitting: string;
    trustWhisper: string;
  };
  privacyLink: string | null | undefined;
  turnstile: TurnstileApi;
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
  labels,
  privacyLink,
  turnstile,
}: LoginSignInFormProps) {
  const emailErrorId = fieldErrors.email ? "signin-email-error" : undefined;
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="signin-email">{labels.email}</Label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="signin-email"
            type="email"
            autoComplete="email"
            placeholder={labels.emailPlaceholder}
            className="auth-conversion-input pl-10"
            value={email}
            onChange={(e) => onEmailChange(e.target.value)}
            aria-invalid={fieldErrors.email ? true : undefined}
            aria-describedby={emailErrorId}
          />
        </div>
        <AuthFieldError id={emailErrorId}>{fieldErrors.email}</AuthFieldError>
      </div>

      <LoginPasswordInput
        id="signin-password"
        label={labels.password}
        value={password}
        onChange={onPasswordChange}
        showPassword={showPassword}
        onToggleShowPassword={onToggleShowPassword}
        showLabel={labels.showPassword}
        hideLabel={labels.hidePassword}
        placeholder={labels.passwordPlaceholder}
        autoComplete="current-password"
        error={fieldErrors.password}
      />

      <div className="-mt-2 flex justify-end">
        <button
          type="button"
          onClick={onForgotPassword}
          className={AUTH_TEXT_LINK_BUTTON_MUTED_CLASS}
        >
          {labels.forgotPassword}
        </button>
      </div>

      {/* Eager interaction-only: token ready before CTA (CF recommended). */}
      {turnstile.enabled ? (
        <TurnstileField
          key={`login-${turnstile.fieldKey}`}
          action={TURNSTILE_ACTIONS.login}
          mode={turnstile.mode}
          onTokenChange={turnstile.setToken}
          onReady={turnstile.setExecute}
        />
      ) : null}

      <Button
        type="submit"
        disabled={submitting || !turnstile.ready}
        className={cn(MARKETING_PRIMARY_CTA_CLASS, "w-full")}
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {labels.submitting}
          </>
        ) : (
          labels.submit
        )}
      </Button>

      {labels.trustWhisper?.trim() ? (
        <p className="auth-login-trust-whisper">
          {privacyLink ? (
            <AuthLegalLink
              href={privacyLink}
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              {labels.trustWhisper}
            </AuthLegalLink>
          ) : (
            labels.trustWhisper
          )}
        </p>
      ) : null}
    </form>
  );
}
