"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { usePasskeysSupported } from "@/hooks/use-passkeys-supported";
import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import { navigateAfterCredentialsSignIn } from "@/lib/auth/auth-credentials-signin-client";
import {
  cancelPasskeyPrompt,
  type PasskeySignInResult,
  passkeyAutofillSupported,
  signInWithPasskey,
} from "@/lib/auth/passkey-client";
import { PASSKEY_CHALLENGE_TTL_MS } from "@/lib/auth/passkey-shared";

/** Ask again before the server forgets, so a tab left open still works. */
const AUTOFILL_REFRESH_MS = PASSKEY_CHALLENGE_TTL_MS - 60_000;

/**
 * Passkeys on the sign-in page: a button, and the browser's own list under
 * the email field while `autofill` is on and that field is on screen. Neither
 * while Ops has passkeys off (`enabled`). The device's own window opens for the
 * button only, and never once `autofill` is off or the page was left.
 */
export function usePasskeySignIn({
  enabled,
  autofill,
  callbackUrl,
}: {
  enabled: boolean;
  autofill: boolean;
  callbackUrl: string;
}) {
  const supported = usePasskeysSupported() === true && enabled;
  const [available, setAvailable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [cancelled, setCancelled] = useState(false);
  const [round, setRound] = useState(0);
  const pressed = useRef<AbortController | null>(null);
  // Not after a refusal: the message must stay, and the button still works.
  const waits = supported && available && autofill && !busy && !errorCode;

  function settle(result: PasskeySignInResult) {
    if (result.kind === "signed-in") {
      trackAuthConversionEvent("auth.login.submit_success", {
        surface: "login",
      });
      navigateAfterCredentialsSignIn(callbackUrl);
      // Stay busy: the page is about to change.
      return;
    }
    setBusy(false);
    if (result.kind === "cancelled") {
      setCancelled(true);
      return;
    }
    if (result.code === "PASSKEY_UNAVAILABLE") setAvailable(false);
    setErrorCode(result.code);
    trackAuthConversionEvent("auth.login.submit_error", {
      surface: "login",
      errorCode: result.code,
    });
  }

  const settlePicked = useEffectEvent(settle);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `round` starts a fresh wait before the challenge runs out
  useEffect(() => {
    if (!waits) return;
    const wait = new AbortController();
    let picked = false;
    void (async () => {
      if (!(await passkeyAutofillSupported()) || wait.signal.aborted) return;
      const result = await signInWithPasskey({
        autofill: true,
        callbackUrl,
        signal: wait.signal,
        onPicked: () => {
          picked = true;
          setErrorCode(null);
          setCancelled(false);
          setBusy(true);
        },
      });
      // Nobody asked for anything yet: a failed start stays silent.
      if (picked) settlePicked(result);
      else if (
        !wait.signal.aborted &&
        result.kind === "failed" &&
        result.code === "PASSKEY_UNAVAILABLE"
      ) {
        setAvailable(false);
      }
    })();
    const refresh = setTimeout(
      () => setRound((value) => value + 1),
      AUTOFILL_REFRESH_MS,
    );
    return () => {
      wait.abort();
      clearTimeout(refresh);
      if (!picked) cancelPasskeyPrompt();
    };
  }, [waits, callbackUrl, round]);

  // A slow answer must not open the device window over the sign-up page or
  // another form, and an open one closes with the page it belongs to.
  useEffect(() => {
    if (!autofill) return;
    return () => {
      pressed.current?.abort();
      cancelPasskeyPrompt();
    };
  }, [autofill]);

  async function start() {
    setErrorCode(null);
    setCancelled(false);
    setBusy(true);
    const wait = new AbortController();
    pressed.current = wait;
    const result = await signInWithPasskey({
      autofill: false,
      callbackUrl,
      signal: wait.signal,
    });
    // Stopped by us, not by the person: nothing to say about it.
    if (wait.signal.aborted && result.kind !== "signed-in") setBusy(false);
    else settle(result);
  }

  return {
    offered: supported && available,
    busy,
    errorCode,
    /** The device window was closed. Nothing went wrong. */
    cancelled,
    clearError: () => {
      setErrorCode(null);
      setCancelled(false);
    },
    start,
  };
}
