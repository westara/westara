"use client";

import type { FormEvent } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
  type PasswordRequirementsLabels,
} from "@/components/auth/password-requirements-checklist";
import {
  TurnstileField,
  type useTurnstile,
} from "@/components/auth/turnstile-field";
import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { passwordRequirementsAllMet } from "@/lib/auth/password";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { AUTH_TEXT_LINK_BUTTON_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type TurnstileApi = ReturnType<typeof useTurnstile>;

type LoginRegisterFormProps = {
  name: string;
  email: string;
  password: string;
  onNameChange: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  fieldErrors: Record<string, string>;
  submitting: boolean;
  onSubmit: (e: FormEvent) => void;
  onSwitchToSignIn: () => void;
  labels: {
    displayName: string;
    namePlaceholder: string;
    email: string;
    emailPlaceholder: string;
    password: string;
    passwordMinPlaceholder: string;
    showPassword: string;
    hidePassword: string;
    createAccount: string;
    creatingAccount: string;
    alreadyHaveAccount: string;
    passwordReqsAria: string;
    passwordReqs: PasswordRequirementsLabels;
  };
  turnstile: TurnstileApi;
  notesConsent: boolean;
  onNotesConsentChange: (value: boolean) => void;
};

export function LoginRegisterForm({
  name,
  email,
  password,
  onNameChange,
  onEmailChange,
  onPasswordChange,
  showPassword,
  onToggleShowPassword,
  fieldErrors,
  submitting,
  onSubmit,
  onSwitchToSignIn,
  labels,
  turnstile,
  notesConsent,
  onNotesConsentChange,
}: LoginRegisterFormProps) {
  const nameErrorId = fieldErrors.displayName
    ? "register-name-error"
    : undefined;
  const emailErrorId = fieldErrors.email ? "register-email-error" : undefined;
  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="register-name">{labels.displayName}</Label>
        <Input
          id="register-name"
          autoComplete="name"
          placeholder={labels.namePlaceholder}
          className="auth-conversion-input"
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          aria-invalid={fieldErrors.displayName ? true : undefined}
          aria-describedby={nameErrorId}
        />
        <AuthFieldError id={nameErrorId}>
          {fieldErrors.displayName}
        </AuthFieldError>
      </div>
      <div className="space-y-2">
        <Label htmlFor="register-email">{labels.email}</Label>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          placeholder={labels.emailPlaceholder}
          className="auth-conversion-input"
          value={email}
          onChange={(e) => onEmailChange(e.target.value)}
          aria-invalid={fieldErrors.email ? true : undefined}
          aria-describedby={emailErrorId}
        />
        <AuthFieldError id={emailErrorId}>{fieldErrors.email}</AuthFieldError>
      </div>
      <LoginPasswordInput
        id="register-password"
        label={labels.password}
        value={password}
        onChange={onPasswordChange}
        showPassword={showPassword}
        onToggleShowPassword={onToggleShowPassword}
        showLabel={labels.showPassword}
        hideLabel={labels.hidePassword}
        placeholder={labels.passwordMinPlaceholder}
        autoComplete="new-password"
        error={fieldErrors.password}
        describedBy={password ? PASSWORD_REQUIREMENTS_LIST_ID : undefined}
      />
      <PasswordRequirementsChecklist
        password={password}
        email={email}
        ariaLabel={labels.passwordReqsAria}
        labels={labels.passwordReqs}
      />
      {turnstile.enabled ? (
        <TurnstileField
          key={`register-${turnstile.fieldKey}`}
          action={TURNSTILE_ACTIONS.register}
          mode={turnstile.mode}
          onTokenChange={turnstile.setToken}
          onReady={turnstile.setExecute}
        />
      ) : null}
      <NotesConsentCheckbox
        id="register-notes-consent"
        checked={notesConsent}
        onCheckedChange={onNotesConsentChange}
        disabled={submitting}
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
        {submitting ? labels.creatingAccount : labels.createAccount}
      </Button>
      <p className="text-center">
        <button
          type="button"
          onClick={onSwitchToSignIn}
          className={AUTH_TEXT_LINK_BUTTON_MUTED_CLASS}
        >
          {labels.alreadyHaveAccount}
        </button>
      </p>
    </form>
  );
}
