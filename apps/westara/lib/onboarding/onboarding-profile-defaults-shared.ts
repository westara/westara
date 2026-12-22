/**
 * Client-safe onboarding profile defaults + skip rules (P0 activation).
 * Currency/timezone inferred; profile step skipped when signup already named the captain.
 */

import type { CaptainLocale } from "@/lib/i18n/config";

/** Currencies offered on the onboarding profile step (subset of supported). */
export const ONBOARDING_CURRENCIES = ["EUR", "USD", "CHF", "GBP"] as const;

export type OnboardingCurrency = (typeof ONBOARDING_CURRENCIES)[number];

const ONBOARDING_CURRENCY_SET = new Set<string>(ONBOARDING_CURRENCIES);

export function isOnboardingCurrency(
  value: string | null | undefined,
): value is OnboardingCurrency {
  return value != null && ONBOARDING_CURRENCY_SET.has(value);
}

/**
 * Home currency from browser timezone first, then UI locale.
 * European product default remains EUR when signals are weak.
 */
export function resolveDefaultCaptainCurrency(options?: {
  locale?: CaptainLocale | null;
  timezone?: string | null;
}): OnboardingCurrency {
  const tz = options?.timezone?.trim() ?? "";

  if (tz.startsWith("America/")) return "USD";
  if (tz === "Europe/London") return "GBP";
  if (tz === "Europe/Zurich") return "CHF";
  if (tz.startsWith("Europe/")) return "EUR";

  if (options?.locale === "de") return "EUR";
  return "EUR";
}

/**
 * Generic profile placeholders used when signup left name blank —
 * do not treat as a real name for skipping the profile step.
 */
const PLACEHOLDER_DISPLAY_NAMES = new Set([
  "you",
  "du",
  "sie",
  "captain",
  "user",
  "westara",
]);

/**
 * Skip onboarding profile when signup (or prior session) already has a real name.
 * Currency + timezone are auto-filled; user can change later in Profile.
 */
export function shouldSkipOnboardingProfileStep(
  displayName: string | null | undefined,
): boolean {
  const name = displayName?.trim() ?? "";
  if (name.length < 1) return false;
  if (PLACEHOLDER_DISPLAY_NAMES.has(name.toLowerCase())) return false;
  return true;
}

export type VisibleOnboardingStepsOptions = {
  /** When false, omit the profile step (name already known). Default true. */
  includeProfile?: boolean;
  /** When false, omit the focus step (chosen at sign-up). Default true. */
  includeFocus?: boolean;
};
