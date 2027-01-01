"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { AlertDialogDescription } from "@/components/ui/alert-dialog";
import { usePasskeysSupported } from "@/hooks/use-passkeys-supported";
import { useProfileCopy } from "@/hooks/use-profile-copy";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import {
  cancelPasskeyPrompt,
  confirmWithPasskey,
} from "@/lib/auth/passkey-client";
import { signOutCaptain } from "@/lib/auth/sign-out-client";

export function needsSignInAgain(error: unknown): boolean {
  return (
    error instanceof CaptainFetchError &&
    error.code === "RECENT_SIGN_IN_REQUIRED"
  );
}

/**
 * "Is it you?" Adding a way in takes a person who is here now. Someone with a
 * passkey confirms on the spot and goes on with `onConfirmed`. Everyone else
 * signs out and comes back afterwards. Any way in counts.
 */
export function SignInAgainDialog({
  open,
  onOpenChange,
  backTo = "/settings/security",
  canConfirm,
  onConfirmed,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  backTo?: string;
  /** The server's word. The browser has to know passkeys as well. */
  canConfirm: boolean;
  /** Go on with the change that was started. Runs after the dialog closed. */
  onConfirmed: () => void;
}) {
  const { passkeys: copy } = useProfileCopy();
  const supported = usePasskeysSupported();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const running = useRef<AbortController>(undefined);

  /** Closes the device window. A late answer changes nothing any more. */
  const stop = useCallback(() => {
    if (!running.current) return;
    running.current.abort();
    running.current = undefined;
    cancelPasskeyPrompt();
  }, []);
  useEffect(() => stop, [stop]);

  function close() {
    stop();
    setBusy(false);
    setError(null);
    setUnavailable(false);
    onOpenChange(false);
  }

  function signInAgain() {
    stop();
    return signOutCaptain({
      callbackUrl: `/login?callbackUrl=${encodeURIComponent(backTo)}`,
    });
  }

  async function confirm() {
    const mine = new AbortController();
    running.current = mine;
    setBusy(true);
    setError(null);
    const result = await confirmWithPasskey(mine.signal);
    if (mine.signal.aborted) return;
    running.current = undefined;
    setBusy(false);
    switch (result.kind) {
      case "confirmed":
        close();
        onConfirmed();
        return;
      case "cancelled":
        return;
      case "unavailable":
        setUnavailable(true);
        return;
      case "failed":
        setError(
          {
            refused: copy.confirmRefused,
            "rate-limited": copy.confirmRateLimited,
            "no-answer": copy.confirmNoAnswer,
          }[result.reason],
        );
    }
  }

  const inPlace = canConfirm && supported === true && !unavailable;

  return (
    <CaptainConfirmDialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else close();
      }}
      title={inPlace ? copy.confirmTitle : copy.reauthTitle}
      description={
        inPlace ? (
          <div className="space-y-3">
            <AlertDialogDescription>{copy.confirmDesc}</AlertDialogDescription>
            {error ? (
              <p role="alert" className="text-destructive">
                {error}
              </p>
            ) : null}
            <button
              type="button"
              className="profile-settings-link captain-touch captain-focus-ring rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
              onClick={() => void signInAgain()}
            >
              {copy.reauthConfirm}
            </button>
          </div>
        ) : unavailable ? (
          `${copy.confirmUnavailable} ${copy.reauthDesc}`
        ) : (
          copy.reauthDesc
        )
      }
      confirmLabel={inPlace ? copy.confirmAction : copy.reauthConfirm}
      confirmDisabled={busy}
      confirmTestId={inPlace ? "confirm-with-passkey" : undefined}
      onConfirm={inPlace ? confirm : signInAgain}
    />
  );
}
