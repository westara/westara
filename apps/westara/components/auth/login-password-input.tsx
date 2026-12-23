"use client";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { PasswordInput } from "@/components/ui/password-input";

type LoginPasswordInputProps = {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  showPassword: boolean;
  onToggleShowPassword: () => void;
  showLabel: string;
  hideLabel: string;
  autoComplete: "current-password" | "new-password";
  error?: string;
  /** Extra describedby ids (e.g. live requirements list). */
  describedBy?: string;
};

/** Shared password field with show/hide toggle for login conversion forms. */
export function LoginPasswordInput({
  id,
  label,
  value,
  onChange,
  showPassword,
  onToggleShowPassword,
  showLabel,
  hideLabel,
  autoComplete,
  error,
  describedBy,
}: LoginPasswordInputProps) {
  const errorId = error ? `${id}-error` : undefined;
  const describedByValue =
    [errorId, describedBy].filter(Boolean).join(" ") || undefined;
  return (
    <div className="auth-field">
      <label htmlFor={id}>{label}</label>
      <PasswordInput
        id={id}
        autoComplete={autoComplete}
        className="auth-conversion-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedByValue}
        visible={showPassword}
        onVisibleChange={() => onToggleShowPassword()}
        showLabel={showLabel}
        hideLabel={hideLabel}
      />
      <AuthFieldError id={errorId}>{error}</AuthFieldError>
    </div>
  );
}
