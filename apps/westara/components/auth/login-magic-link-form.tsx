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
  passkeys?: boolean;
  /** Calm sign-in: the address stays here while the code field opens below. */
  onCard?: boolean;
};

/** Ask for an emailed link: sign in without a password, or set a new one. */
export function LoginMagicLinkForm({
  email,
  onEmailChange,
  error,
  onSubmit,
  link,
  submitLabel,
  passkeys,
  onCard = false,
}: LoginMagicLinkFormProps) {
  const waiting = onCard && link.sent !== null;
  return (
    <form
      onSubmit={(event) => {
        // Return in the locked address must not send another letter.
        if (waiting) event.preventDefault();
        else onSubmit(event);
      }}
      className="auth-stage__stack"
      noValidate
    >
      <StageEmailField
        id="magic-email"
        value={email}
        onChange={onEmailChange}
        error={error}
        passkeys={passkeys}
        readOnly={waiting}
        onChangeAddress={waiting ? link.restart : undefined}
      />
      {waiting ? null : (
        <>
          <EmailLinkCheck link={link} />
          <StageButton type="submit" busy={link.sending}>
            {submitLabel}
          </StageButton>
        </>
      )}
    </form>
  );
}
