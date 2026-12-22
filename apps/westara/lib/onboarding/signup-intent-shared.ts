/**
 * Client-safe signup → onboarding intent (optional focus chosen at Konto erstellen).
 * Survives verify-email in the same browser via sessionStorage.
 * Bound to email so a later sign-up on the same browser cannot inherit focus.
 */

import {
  type CaptainFocus,
  normalizeCaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";

export const SIGNUP_INTENT_STORAGE_KEY = "captain.signup.intent";

export type SignupIntent = {
  /** User tapped a focus chip on sign-up. */
  focusChosen: boolean;
  captainFocus: CaptainFocus;
  /** Normalized email the intent belongs to (required for skip). */
  email: string;
};

export function isCaptainFocusValue(value: unknown): value is CaptainFocus {
  return value === "unified" || value === "household" || value === "portfolio";
}

function normalizeEmail(email: string | null | undefined): string {
  return email?.trim().toLowerCase() ?? "";
}

export function readSignupIntent(): SignupIntent | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SIGNUP_INTENT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SignupIntent>;
    if (parsed.focusChosen !== true) return null;
    if (!isCaptainFocusValue(parsed.captainFocus)) return null;
    const email = normalizeEmail(parsed.email);
    if (!email) return null;
    return {
      focusChosen: true,
      captainFocus: normalizeCaptainFocus(parsed.captainFocus),
      email,
    };
  } catch {
    return null;
  }
}

/**
 * Intent for this captain only — rejects stale chips from another account
 * on the same browser.
 */
export function readSignupIntentForEmail(
  email: string | null | undefined,
): SignupIntent | null {
  const intent = readSignupIntent();
  if (!intent) return null;
  const normalized = normalizeEmail(email);
  if (!normalized || intent.email !== normalized) return null;
  return intent;
}

export function writeSignupIntent(intent: {
  focusChosen: true;
  captainFocus: CaptainFocus;
  email: string;
}): void {
  if (typeof sessionStorage === "undefined") return;
  const email = normalizeEmail(intent.email);
  if (!email) return;
  try {
    const payload: SignupIntent = {
      focusChosen: true,
      captainFocus: normalizeCaptainFocus(intent.captainFocus),
      email,
    };
    sessionStorage.setItem(SIGNUP_INTENT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Quota / private mode.
  }
}

export function clearSignupIntent(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(SIGNUP_INTENT_STORAGE_KEY);
  } catch {
    // Ignore.
  }
}

/** When focus was chosen at signup for this email, onboarding can skip the focus step. */
export function shouldSkipOnboardingFocusStep(
  intent: SignupIntent | null | undefined,
): boolean {
  return intent?.focusChosen === true && Boolean(intent.email);
}
