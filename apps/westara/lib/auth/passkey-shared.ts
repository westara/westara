/** Client-safe passkey helpers (no DB, no secrets). */

import { deviceLabelFromUserAgent } from "@/lib/auth/captain-session-shared";

export const PASSKEY_PROVIDER_ID = "passkey";
export const PASSKEY_NAME_MAX_LENGTH = 60;
export const PASSKEYS_PER_CAPTAIN_MAX = 20;

/** Adding or removing one asks for a sign-in at most this old. */
export const PASSKEY_RECENT_SIGN_IN_MS = 15 * 60_000;

/** The browser gives up after this, and the server forgets the challenge. */
export const PASSKEY_CHALLENGE_TTL_MS = 5 * 60_000;

/** After "Confirm with passkey": time to fill in the form and send it. */
export const PASSKEY_CONFIRM_TTL_MS = 5 * 60_000;

export type PasskeyListItem = {
  id: string;
  name: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type PasskeySettingsSnapshot = {
  /** False on a host that cannot hold passkeys, for demo accounts, or paused. */
  available: boolean;
  /** Ops has passkeys off. Saved ones stay, but do not sign anyone in. */
  paused: boolean;
  passkeys: PasskeyListItem[];
  recentSignIn: boolean;
  /** One of these passkeys may stand in for a recent sign-in. */
  canConfirm: boolean;
  twoFactorEnabled: boolean;
};

/** Any way in counts. A missing or future time never does. */
export function isRecentSignIn(
  signInAtMs: number | null | undefined,
  nowMs: number,
): boolean {
  if (typeof signInAtMs !== "number" || !Number.isFinite(signInAtMs)) {
    return false;
  }
  const ageMs = nowMs - signInAtMs;
  return ageMs >= 0 && ageMs <= PASSKEY_RECENT_SIGN_IN_MS;
}

/** The typed name, or the device the passkey was made on. */
export function passkeyName(
  typed: string | null | undefined,
  userAgent: string | null | undefined,
): string {
  const name = (typed ?? "").replace(/\s+/g, " ").trim();
  return (name || deviceLabelFromUserAgent(userAgent)).slice(
    0,
    PASSKEY_NAME_MAX_LENGTH,
  );
}

/** Signed in again after onboarding: this is not the first visit. */
export function isReturningSignIn(
  signInAtMs: number | null | undefined,
  onboardingCompletedAt: string | null | undefined,
): boolean {
  const onboardedMs = Date.parse(onboardingCompletedAt ?? "");
  return (
    typeof signInAtMs === "number" &&
    Number.isFinite(onboardedMs) &&
    onboardedMs < signInAtMs
  );
}

/**
 * Whether a passkey offer can come up in this session at all. Only an emailed
 * sign-in still fresh enough to add one with a single tap, and never before
 * onboarding is done. The server checks the rest.
 */
export function mayOfferPasskey(input: {
  signInProvider: string | null | undefined;
  signInAtMs: number | null | undefined;
  onboardingCompletedAt: string | null | undefined;
  nowMs: number;
}): boolean {
  return (
    input.signInProvider === "email" &&
    isRecentSignIn(input.signInAtMs, input.nowMs) &&
    Number.isFinite(Date.parse(input.onboardingCompletedAt ?? ""))
  );
}

export type PasskeyOffer = {
  show: boolean;
  /** Only the first account or booking is missing. Ask again. */
  later: boolean;
  /** There are passkeys already, but maybe none on this device. */
  anotherDevice: boolean;
};
