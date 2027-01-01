"use client";

import { KeyRound } from "lucide-react";
import { useEffect, useRef } from "react";

import { StageButton } from "@/components/auth/auth-stage-controls";

/** Second way in on the sign-in page. The email form stays the main one. */
export function LoginPasskeyButton({
  label,
  hint,
  cancelled,
  busy,
  onClick,
}: {
  label: string;
  /** What a passkey is, in plain words. */
  hint: string;
  /** The device window was closed. Says nothing, only takes the focus back. */
  cancelled: boolean;
  busy: boolean;
  onClick: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  // It was disabled while the device window was open, so it lost the focus.
  useEffect(() => {
    if (cancelled) button.current?.focus();
  }, [cancelled]);
  return (
    <div className="auth-passkey">
      <StageButton
        ref={button}
        tone="plain"
        busy={busy}
        onClick={onClick}
        aria-describedby="login-passkey-hint"
        data-short-label="Passkey"
        data-testid="login-passkey"
      >
        {busy ? null : <KeyRound className="size-4.5 shrink-0" aria-hidden />}
        <span className="auth-btn__label">{label}</span>
      </StageButton>
      <p
        id="login-passkey-hint"
        className="auth-stage__fine auth-stage__fine--under"
      >
        {hint}
      </p>
    </div>
  );
}
