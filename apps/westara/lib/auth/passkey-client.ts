/** Browser side of passkeys: ask our server, ask the device, answer. */

import {
  browserSupportsWebAuthnAutofill,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
} from "@simplewebauthn/browser";

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { signInWithPasskeyToken } from "@/lib/auth/auth-credentials-signin-client";
import { notePasskeyUsedHere } from "@/lib/auth/passkey-device-shared";
import {
  PASSKEY_CHALLENGE_TTL_MS,
  type PasskeyListItem,
} from "@/lib/auth/passkey-shared";

export type PasskeySignInResult =
  | { kind: "signed-in" }
  /** Closed the device's own window, or another request took its place. */
  | { kind: "cancelled" }
  | { kind: "failed"; code: string };

/** What the person proves when two-factor is on. */
export type PasskeyProof = { totpCode?: string; recovery?: boolean };

const post = (body: unknown) => ({
  method: "POST",
  body: JSON.stringify(body),
});

function errorName(error: unknown): string {
  if (!(error instanceof Error)) return "";
  // The library wraps some browser errors and keeps the first one as cause.
  return error.cause instanceof Error ? error.cause.name : error.name;
}

function isCancelled(error: unknown): boolean {
  return ["AbortError", "NotAllowedError"].includes(errorName(error));
}

function errorCode(error: unknown): string {
  if (error instanceof CaptainFetchError) return error.code ?? "FAILED";
  return errorName(error) === "InvalidStateError" ? "PASSKEY_EXISTS" : "FAILED";
}

export const passkeyAutofillSupported = browserSupportsWebAuthnAutofill;

/** Ends an open device window or a waiting autofill request. */
export function cancelPasskeyPrompt(): void {
  WebAuthnAbortService.cancelCeremony();
}

/**
 * `autofill`: wait quietly until someone picks a passkey from the browser's
 * list under the email field. `onPicked` runs once the device has answered.
 * `signal` stops a wait that has not begun: one device request at a time, and
 * a late one would close the window the person just opened.
 */
export async function signInWithPasskey(input: {
  autofill: boolean;
  callbackUrl: string;
  onPicked?: () => void;
  signal?: AbortSignal;
}): Promise<PasskeySignInResult> {
  try {
    const { options } = await captainFetchJson<{
      options: PublicKeyCredentialRequestOptionsJSON;
    }>("/api/auth/passkey/options", { method: "POST" });
    if (input.signal?.aborted) return { kind: "cancelled" };
    const response = await startAuthentication({
      optionsJSON: options,
      useBrowserAutofill: input.autofill,
    });
    input.onPicked?.();
    const { token } = await captainFetchJson<{ token: string }>(
      "/api/auth/passkey/verify",
      post({ response }),
    );
    const outcome = await signInWithPasskeyToken({
      token,
      callbackUrl: input.callbackUrl,
    });
    if (!outcome.ok) return { kind: "failed", code: outcome.errorCode };
    // Not after the QR code: that passkey is on the phone.
    if (response.authenticatorAttachment === "platform") notePasskeyUsedHere();
    return { kind: "signed-in" };
  } catch (error) {
    if (isCancelled(error)) return { kind: "cancelled" };
    return { kind: "failed", code: errorCode(error) };
  }
}

export type PasskeyConfirmResult =
  | { kind: "confirmed" }
  /** Closed the device's own window, or the dialog. */
  | { kind: "cancelled" }
  /** Passkeys were paused, the last one was removed, or the session ended. */
  | { kind: "unavailable" }
  | { kind: "failed"; reason: "refused" | "rate-limited" | "no-answer" };

/**
 * "Is it you?": one of this account's own passkeys instead of a new sign-in.
 * The server keeps the result in a cookie that is good for one change. `signal`
 * keeps the device window closed when the dialog is gone before it opened.
 */
export async function confirmWithPasskey(
  signal: AbortSignal,
): Promise<PasskeyConfirmResult> {
  let asking = false;
  try {
    const { options } = await captainFetchJson<{
      options: PublicKeyCredentialRequestOptionsJSON;
    }>("/api/settings/passkeys/confirm/options", { method: "POST" });
    if (signal.aborted) return { kind: "cancelled" };
    asking = true;
    const response = await startAuthentication({ optionsJSON: options });
    asking = false;
    await captainFetchJson(
      "/api/settings/passkeys/confirm",
      post({ response }),
    );
    return { kind: "confirmed" };
  } catch (error) {
    if (asking) {
      return isCancelled(error)
        ? { kind: "cancelled" }
        : { kind: "failed", reason: "refused" };
    }
    const status = error instanceof CaptainFetchError ? error.status : 0;
    if (status === 401 || status === 404) return { kind: "unavailable" };
    if (status === 429) return { kind: "failed", reason: "rate-limited" };
    if (status === 400) return { kind: "failed", reason: "refused" };
    return { kind: "failed", reason: "no-answer" };
  }
}

/** A challenge the device never answered. Getting it may have cost a code. */
export type UnusedPasskeyChallenge = {
  options: PublicKeyCredentialCreationOptionsJSON;
  until: number;
};

export type PasskeyAddResult =
  | { kind: "added"; passkey: PasskeyListItem; unused?: undefined }
  | { kind: "cancelled"; unused?: UnusedPasskeyChallenge }
  | { kind: "failed"; code: string; unused?: UnusedPasskeyChallenge };

/** `unused`: what the last try left over, so a new one needs no new code. */
export async function addPasskey(input: {
  name: string;
  proof: PasskeyProof;
  unused?: UnusedPasskeyChallenge;
}): Promise<PasskeyAddResult> {
  let unused =
    input.unused && input.unused.until > Date.now() ? input.unused : undefined;
  try {
    if (!unused) {
      const { options } = await captainFetchJson<{
        options: PublicKeyCredentialCreationOptionsJSON;
      }>("/api/settings/passkeys/options", post(input.proof));
      unused = {
        options,
        until: Date.now() + PASSKEY_CHALLENGE_TTL_MS - 60_000,
      };
    }
    const response = await startRegistration({ optionsJSON: unused.options });
    unused = undefined;
    const { passkey } = await captainFetchJson<{ passkey: PasskeyListItem }>(
      "/api/settings/passkeys",
      post({ name: input.name, response }),
    );
    return { kind: "added", passkey };
  } catch (error) {
    const left = unused ? { unused } : {};
    if (isCancelled(error)) return { kind: "cancelled", ...left };
    return { kind: "failed", code: errorCode(error), ...left };
  }
}
