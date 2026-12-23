"use client";

import { useCallback, useState, useSyncExternalStore } from "react";

import { useTurnstile } from "@/components/auth/turnstile-field";
import { useAuthCopy } from "@/hooks/use-auth-copy";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import type { AuthConversionSurface } from "@/lib/analytics/auth-conversion-funnel-shared";
import { signInWithEmail } from "@/lib/auth/auth-email-signin-client";
import {
  FORGOT_PASSWORD_RESEND_COOLDOWN_SEC,
  isSilentEmailSignInError,
} from "@/lib/auth/forgot-password-shared";
import {
  TURNSTILE_ACTIONS,
  turnstileGateFailureCopy,
} from "@/lib/auth/turnstile-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

/**
 * Resend countdown clock. `Date.now` stays out of render (`react-hooks/purity`).
 * The snapshot is a cached millisecond; the interval publishes a new one.
 */
const cooldownListeners = new Set<() => void>();
let cooldownNowMs = 0;
let cooldownTimer: ReturnType<typeof setInterval> | null = null;

function subscribeCooldownNow(onStoreChange: () => void) {
  cooldownListeners.add(onStoreChange);
  if (cooldownTimer == null) {
    cooldownNowMs = Date.now();
    cooldownTimer = setInterval(() => {
      cooldownNowMs = Date.now();
      for (const listener of cooldownListeners) listener();
    }, 250);
  }
  return () => {
    cooldownListeners.delete(onStoreChange);
    if (cooldownListeners.size === 0 && cooldownTimer != null) {
      clearInterval(cooldownTimer);
      cooldownTimer = null;
      cooldownNowMs = 0;
    }
  };
}

function getCooldownNowMs() {
  return cooldownNowMs;
}

function subscribeCooldownIdle() {
  return () => {};
}

function getCooldownIdleNowMs() {
  return 0;
}

export type EmailLinkRequestInput = {
  email: string;
  callbackUrl: string;
  /** Sign-up facts that must survive another device (campaign, invitation). */
  signup?: string;
};

export type EmailLinkSent = {
  /** The typed address, or null when only the page address says "sent". */
  email: string | null;
  callbackUrl: string;
  signup?: string;
};

/**
 * Ask for an emailed link and show the inbox step. One owner for sign-up,
 * login, forgot password, and invites, so all four behave the same.
 */
export function useEmailLink(options: {
  surface: AuthConversionSurface;
  initialSent?: EmailLinkSent | null;
}) {
  const { surface } = options;
  const auth = useAuthCopy();
  const turnstile = useTurnstile(TURNSTILE_ACTIONS.magicLink);
  const [sent, setSent] = useState<EmailLinkSent | null>(
    options.initialSent ?? null,
  );
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);

  const isSent = sent !== null;
  const cooldownMs = FORGOT_PASSWORD_RESEND_COOLDOWN_SEC * 1000;
  // Tick only while the inbox step is on screen.
  const clockMs = useSyncExternalStore(
    isSent ? subscribeCooldownNow : subscribeCooldownIdle,
    isSent ? getCooldownNowMs : getCooldownIdleNowMs,
    getCooldownIdleNowMs,
  );
  // `?sent=1` starts without an epoch. Stamp it once the client clock exists,
  // never from 0, which would expire the cooldown.
  if (isSent && resendAt === 0 && clockMs > 0) {
    setResendAt(clockMs + cooldownMs);
  } else if (!isSent && resendAt !== 0) {
    setResendAt(0);
  }
  const resendSeconds = !isSent
    ? 0
    : resendAt > 0 && clockMs > 0
      ? Math.max(0, Math.ceil((resendAt - clockMs) / 1000))
      : FORGOT_PASSWORD_RESEND_COOLDOWN_SEC;

  const { enabled, waitForToken, reset } = turnstile;

  /** True when the inbox step is showing. */
  const send = useCallback(
    async (input: EmailLinkRequestInput): Promise<boolean> => {
      setError(null);
      let ok = false;
      await withBusy(setSending, async () => {
        const fail = (message: string, errorCode?: string) => {
          setError(message);
          reset();
          trackAuthConversionEvent(
            surface === "sign-up"
              ? "auth.signup.submit_error"
              : "auth.login.submit_error",
            errorCode ? { surface, errorCode } : { surface },
          );
        };
        try {
          if (enabled) {
            let token = "";
            try {
              // A stalled check remounts itself and drops whoever waits on it.
              // One more wait covers that without asking for a second click.
              token = await waitForToken().catch(() => waitForToken());
            } catch {
              fail(auth.errors.turnstileRequired);
              return;
            }
            // Siteverify plus a short-lived pass cookie: the Email provider
            // cannot carry the raw token into sendVerificationRequest.
            const gate = await fetch("/api/auth/turnstile", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({
                token,
                action: TURNSTILE_ACTIONS.magicLink,
              }),
            });
            if (!gate.ok) {
              // 503 = check temporarily unavailable, not a failed challenge.
              fail(
                turnstileGateFailureCopy(gate.status) === "unavailable"
                  ? auth.authError("Configuration")
                  : auth.errors.turnstileFailed,
              );
              return;
            }
          }

          const outcome = await signInWithEmail({ ...input, surface });
          // A silent denial (closed registration, unknown mailbox) uses the
          // same screen and does not reveal that no mail was sent.
          if (!outcome.ok && !isSilentEmailSignInError(outcome.errorCode)) {
            fail(auth.authError(outcome.errorCode), outcome.errorCode);
            return;
          }

          // Token and pass cookie are single-use; remount before another send.
          reset();
          setResendAt(Date.now() + cooldownMs);
          setSent({
            email: input.email,
            callbackUrl: input.callbackUrl,
            signup: input.signup,
          });
          ok = true;
        } catch {
          fail(auth.errors.emailSignin);
        }
      });
      return ok;
    },
    [auth, cooldownMs, enabled, reset, surface, waitForToken],
  );

  const restart = useCallback(() => {
    setSent(null);
    setError(null);
  }, []);

  return {
    turnstile,
    sent,
    sending,
    error,
    setError,
    resendSeconds,
    send,
    restart,
  };
}

export type EmailLinkApi = ReturnType<typeof useEmailLink>;
