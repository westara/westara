/**
 * Preference wizard (profile, Ziele, launch).
 * Off until there is another question worth asking.
 * Flip {@link PREFERENCE_WIZARD_ENABLED} to send incomplete captains to
 * `/onboarding` again. Captains who already finished while this was off stay finished.
 */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { normalizeCaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import {
  givenDisplayName,
  PLACEHOLDER_DISPLAY_NAME,
} from "@/lib/captain/profile/placeholder-name-shared";
import { isCaptainLocale } from "@/lib/i18n/config";
import {
  type OnboardingCurrency,
  resolveDefaultCaptainCurrency,
} from "@/lib/onboarding/onboarding-profile-defaults-shared";

export const PREFERENCE_WIZARD_ENABLED = false;

/** Survives the Einrichten query strip so the focus line stays after refresh. */
export const PARKED_FOCUS_HINT_STORAGE_KEY = "westara.activation-focus-hint";

/** Fired when parked first-run stamps baseCurrency & timezone so UI settles cleanly. */
export const PARKED_PREFERENCE_SETTLED_EVENT =
  "westara:parked-preference-settled";

/** Same destination as `ONBOARDING_HANDOFF_PATH`. Kept here so proxy stays light. */
export const PARKED_CAPTAIN_ENTRY = "/bridge?setup=1&from=onboarding";

export function isPreferenceWizardEnabled(): boolean {
  return PREFERENCE_WIZARD_ENABLED;
}

/**
 * The given name, otherwise the "no name yet" marker. A name is never guessed
 * from the mailbox: "info" or "mm1982" reads worse than no name.
 */
export function parkedPreferenceDisplayName(input: {
  displayName?: string | null;
}): string {
  return (
    givenDisplayName(input.displayName).slice(0, 80) || PLACEHOLDER_DISPLAY_NAME
  );
}

/** True when this request is already the parked Einrichten handoff. */
const PARKED_HANDOFF_PATHS = new Set([
  "/bridge",
  "/bridge/wealth",
  "/bridge/household",
]);

export function isParkedOnboardingHandoff(
  requestPath: string | null | undefined,
): boolean {
  if (!requestPath) return false;
  const hash = requestPath.indexOf("#");
  const withoutHash = hash >= 0 ? requestPath.slice(0, hash) : requestPath;
  const q = withoutHash.indexOf("?");
  const path = q >= 0 ? withoutHash.slice(0, q) : withoutHash;
  const search = q >= 0 ? withoutHash.slice(q + 1) : "";
  // `/bridge` opens an Übersicht dashboard (2026-12-21) and keeps the
  // query, so the hand-off lands on either dashboard too.
  if (!PARKED_HANDOFF_PATHS.has(path)) return false;
  const params = new URLSearchParams(search);
  return params.get("setup") === "1" && params.get("from") === "onboarding";
}

/** Build `/bridge/<dashboard>?setup=1&from=onboarding` preserving existing query params. */
export function buildParkedDashboardEntry(
  dashboardPath: string,
  currentSearch = "",
): string {
  const cleanSearch = currentSearch.startsWith("?")
    ? currentSearch.slice(1)
    : currentSearch;
  const params = new URLSearchParams(cleanSearch);
  params.set("setup", "1");
  params.set("from", "onboarding");
  return `${dashboardPath}?${params.toString()}`;
}

/** Drop `from=onboarding` in place while keeping `?setup=1`, other params, and hash. */
export function stripOnboardingFromQuery(
  pathname: string,
  search: string,
  hash = "",
): string {
  const cleanSearch = search.startsWith("?") ? search.slice(1) : search;
  const params = new URLSearchParams(cleanSearch);
  params.delete("from");
  const nextSearch = params.toString();
  return `${pathname}${nextSearch ? `?${nextSearch}` : ""}${hash}`;
}

/**
 * Where an incomplete captain goes while the wizard is parked.
 * `null` means stay (already on Einrichten, or the path header is missing
 * and the browser finish will move them).
 *
 * When `dashboardPath` (e.g. `/bridge/wealth`) is provided, resolves directly
 * to that dashboard with `setup=1&from=onboarding` in one redirect hop,
 * preserving existing query parameters.
 */
export function resolveParkedCaptainEntry(
  requestPath: string | null | undefined,
  dashboardPath?: string,
): string | null {
  if (!requestPath) return null;
  if (dashboardPath) {
    const hash = requestPath.indexOf("#");
    const withoutHash = hash >= 0 ? requestPath.slice(0, hash) : requestPath;
    const q = withoutHash.indexOf("?");
    const path = q >= 0 ? withoutHash.slice(0, q) : withoutHash;
    const search = q >= 0 ? withoutHash.slice(q + 1) : "";
    const params = new URLSearchParams(search);
    if (
      path === dashboardPath &&
      params.get("setup") === "1" &&
      params.get("from") === "onboarding"
    ) {
      return null;
    }
    return buildParkedDashboardEntry(dashboardPath, search);
  }
  if (isParkedOnboardingHandoff(requestPath)) return null;
  return PARKED_CAPTAIN_ENTRY;
}

export function buildParkedPreferenceCompletion(input: {
  displayName?: string | null;
  locale?: string | null;
  timezone: string;
  captainFocus?: string | null;
}): {
  profile: {
    displayName: string;
    baseCurrency: OnboardingCurrency;
    timezone: string;
  };
  portfolioChoice: "fresh";
  captainFocus: CaptainFocus;
} {
  const locale = isCaptainLocale(input.locale) ? input.locale : null;
  return {
    profile: {
      displayName: parkedPreferenceDisplayName(input),
      baseCurrency: resolveDefaultCaptainCurrency({
        locale,
        timezone: input.timezone,
      }),
      timezone: input.timezone,
    },
    portfolioChoice: "fresh",
    captainFocus: normalizeCaptainFocus(input.captainFocus),
  };
}
