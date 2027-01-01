"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import type { ComponentProps, ReactNode } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import { Input } from "@/components/ui/input";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { cn } from "@/lib/utils";

/** Shows the shape of an address. The same in every language. */
const EMAIL_EXAMPLE = "name@example.com";

type StageButtonProps = ComponentProps<"button"> & {
  /** One `main` per screen. Everything else is `plain` or a text link. */
  tone?: "main" | "plain";
  /** Keeps the label and adds a spinner, so the button does not jump. */
  busy?: boolean;
};

export function StageButton({
  tone = "main",
  busy = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: StageButtonProps) {
  return (
    <button
      {...props}
      type={type}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={cn("auth-btn", `auth-btn--${tone}`, className)}
    >
      {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
}

/** Tier 2 group below the email form: divider, then outline buttons. */
export function StageSecondary({
  divider,
  compactRow = false,
  children,
}: {
  divider: string;
  /** On phones (<900px), arrange secondary auth buttons in a single 2/3-up row. */
  compactRow?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="auth-stage__secondary">
      <p className="auth-stage__or">{divider}</p>
      {compactRow ? (
        <div className="auth-stage__secondary-grid">{children}</div>
      ) : (
        children
      )}
    </div>
  );
}

export function StageEmailField({
  id,
  value,
  onChange,
  error,
  readOnly = false,
  passkeys = false,
  onChangeAddress,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  readOnly?: boolean;
  /** Sign-in only: the browser may list passkeys under this field. */
  passkeys?: boolean;
  /** The letter is on its way: offer another address beside the label. */
  onChangeAddress?: () => void;
}) {
  const auth = useAuthCopy();
  const inbox = useTranslations("auth.stage.inbox");
  const errorId = error ? `${id}-error` : undefined;
  return (
    <div className="auth-field">
      <label htmlFor={id}>{auth.form.email}</label>
      <Input
        id={id}
        name="email"
        type="email"
        inputMode="email"
        autoComplete={passkeys ? "email webauthn" : "email"}
        autoCapitalize="none"
        spellCheck={false}
        placeholder={EMAIL_EXAMPLE}
        className="auth-conversion-input"
        value={value}
        readOnly={readOnly}
        onChange={(event) => {
          if (!readOnly) onChange(event.target.value);
        }}
        aria-invalid={error ? true : undefined}
        aria-describedby={errorId}
      />
      {onChangeAddress ? (
        <button
          type="button"
          className="auth-link auth-field__aside"
          onClick={onChangeAddress}
        >
          {inbox("changeEmail")}
        </button>
      ) : null}
      <AuthFieldError id={errorId}>{error}</AuthFieldError>
    </div>
  );
}
