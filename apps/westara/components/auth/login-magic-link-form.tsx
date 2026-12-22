"use client";

import { Mail } from "lucide-react";
import type { FormEvent } from "react";

import { AuthFieldError } from "@/components/auth/auth-field-error";
import {
  TurnstileField,
  type useTurnstile,
} from "@/components/auth/turnstile-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { splitMagicSentAroundEmail } from "@/lib/auth/forgot-password-shared";
import { TURNSTILE_ACTIONS } from "@/lib/auth/turnstile-shared";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type TurnstileApi = ReturnType<typeof useTurnstile>;

type LoginMagicLinkFormProps = {
  email: string;
  onEmailChange: (value: string) => void;
  fieldErrors: Record<string, string>;
  submitting: boolean;
  magicSent: boolean;
  /** Seconds until another send is allowed. 0 means the button can submit. */
  resendCooldownSeconds: number;
  onSubmit: (e: FormEvent) => void;
  onResend: () => void;
  labels: {
    email: string;
    emailPlaceholder: string;
    magicIntro: string;
    sent: string;
    /** Masked address already interpolated into `sent`, or null for the generic line. */
    sentEmail: string | null;
    spamHint: string;
    sendMagicLink: string;
    sending: string;
    resend: string;
    resendIn: string;
  };
  turnstile: TurnstileApi;
};

export function LoginMagicLinkForm({
  email,
  onEmailChange,
  fieldErrors,
  submitting,
  magicSent,
  resendCooldownSeconds,
  onSubmit,
  onResend,
  labels,
  turnstile,
}: LoginMagicLinkFormProps) {
  if (magicSent) {
    const resendBlocked =
      submitting || resendCooldownSeconds > 0 || !turnstile.ready;
    return (
      <div className="space-y-4">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[var(--captain-gold)]/12">
          <Mail className="size-5 text-[var(--captain-gold)]" aria-hidden />
        </div>
        <div className="space-y-1">
          <p className="mx-auto max-w-[34ch] text-center text-sm leading-relaxed text-foreground">
            <MagicSentCopy text={labels.sent} email={labels.sentEmail} />
          </p>
          <p className="text-center text-xs leading-snug text-muted-foreground">
            {labels.spamHint}
          </p>
        </div>
        {turnstile.enabled ? (
          <TurnstileField
            key={`magic-sent-${turnstile.fieldKey}`}
            action={TURNSTILE_ACTIONS.magicLink}
            mode={turnstile.mode}
            onTokenChange={turnstile.setToken}
            onReady={turnstile.setExecute}
          />
        ) : null}
        <button
          type="button"
          onClick={onResend}
          disabled={resendBlocked}
          className="captain-button captain-button-outline captain-touch w-full"
        >
          {submitting
            ? labels.sending
            : resendCooldownSeconds > 0
              ? labels.resendIn
              : labels.resend}
        </button>
      </div>
    );
  }

  const emailErrorId = fieldErrors.email ? "magic-email-error" : undefined;

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <p className="auth-login-magic-intro">{labels.magicIntro}</p>
      <div className="space-y-2">
        <Label htmlFor="magic-email">{labels.email}</Label>
        <div className="relative">
          <Mail
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden
          />
          <Input
            id="magic-email"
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
      {turnstile.enabled ? (
        <TurnstileField
          key={`magic-${turnstile.fieldKey}`}
          action={TURNSTILE_ACTIONS.magicLink}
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
        {submitting ? labels.sending : labels.sendMagicLink}
      </Button>
    </form>
  );
}

function MagicSentCopy({
  text,
  email,
}: {
  text: string;
  email: string | null;
}) {
  const parts = splitMagicSentAroundEmail(text, email);
  if (!parts.email) return text;
  return (
    <>
      {parts.before}
      <span className="block">
        <span className="font-medium">{parts.email}</span>
        {parts.punct}
      </span>
      {parts.after}
    </>
  );
}
