"use client";

import type { FormEvent } from "react";

import { EmailLinkCheck } from "@/components/auth/auth-inbox-step";
import {
  StageButton,
  StageEmailField,
} from "@/components/auth/auth-stage-controls";
import type { EmailLinkApi } from "@/hooks/use-email-link";

type LoginMagicLinkFormProps = {
  email: string;
  onEmailChange: (value: string) => void;
  error?: string;
  onSubmit: (event: FormEvent) => void;
  link: EmailLinkApi;
  submitLabel: string;
};

/** Ask for an emailed link: sign in without a password, or set a new one. */
export function LoginMagicLinkForm({
  email,
  onEmailChange,
  error,
  onSubmit,
  link,
  submitLabel,
}: LoginMagicLinkFormProps) {
  return (
    <form onSubmit={onSubmit} className="auth-stage__stack" noValidate>
      <StageEmailField
        id="magic-email"
        value={email}
        onChange={onEmailChange}
        error={error}
      />
      <EmailLinkCheck link={link} />
      <StageButton type="submit" busy={link.sending}>
        {submitLabel}
      </StageButton>
    </form>
  );
}
