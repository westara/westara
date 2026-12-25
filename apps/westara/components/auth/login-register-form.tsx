"use client";

import type { FormEvent } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import { LoginPasswordInput } from "@/components/auth/login-password-input";
import {
  PASSWORD_REQUIREMENTS_LIST_ID,
  PasswordRequirementsChecklist,
} from "@/components/auth/password-requirements-checklist";
import {
  TurnstileField,
  type useTurnstile,
} from "@/components/auth/turnstile-field";
import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { passwordRequirementsAllMet } from "@/lib/auth/password-policy-shared";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";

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
  turnstile,
  notesConsent,
  onNotesConsentChange,
}: LoginRegisterFormProps) {
  const auth = useAuthCopy();
  const nameErrorId = fieldErrors.displayName
    ? "register-name-error"
    : undefined;
  return (
    <form onSubmit={onSubmit} className="auth-stage__stack" noValidate>
      <div className="auth-field">
        <label htmlFor="register-name">{auth.form.displayName}</label>
        <Input
          id="register-name"
          autoComplete="name"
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
      <StageEmailField
        id="register-email"
        value={email}
        onChange={onEmailChange}
        error={fieldErrors.email}
      />
      <LoginPasswordInput
        id="register-password"
        label={auth.form.password}
        value={password}
        onChange={onPasswordChange}
        showPassword={showPassword}
        onToggleShowPassword={onToggleShowPassword}
        showLabel={auth.form.showPassword}
        hideLabel={auth.form.hidePassword}
        autoComplete="new-password"
        error={fieldErrors.password}
        describedBy={password ? PASSWORD_REQUIREMENTS_LIST_ID : undefined}
      />
      <PasswordRequirementsChecklist
        password={password}
        email={email}
        ariaLabel={auth.form.passwordReqsAria}
        labels={auth.form.passwordReqs}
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
      <StageButton
        type="submit"
        busy={submitting}
        disabled={
          !turnstile.ready ||
          (password.length > 0 &&
            !passwordRequirementsAllMet(password, { email }))
        }
      >
        {auth.login.createAccount}
      </StageButton>
      <button type="button" onClick={onSwitchToSignIn} className="auth-link">
        {auth.login.alreadyHaveAccount}
      </button>
    </form>
  );
}
