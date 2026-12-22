/** Client-safe handoff from preference wizard → first product action. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { importWizardHrefWithMode } from "@/lib/captain/import/import-wizard-shared";
import type { OnboardingPortfolioChoice } from "@/lib/onboarding/onboarding-shared";

/**
 * Default Overview handoff — Einrichten open + one-time welcome.
 * Used for manual / empty-start and explore-first soft skip.
 */
export const ONBOARDING_HANDOFF_PATH =
  "/bridge?setup=1&from=onboarding" as const;

/** After a successful first import from the preference wizard. */
export const ONBOARDING_POST_IMPORT_PATH = "/bridge" as const;

export type OnboardingHandoffInput = {
  captainFocus?: CaptainFocus | null;
  portfolioChoice?: OnboardingPortfolioChoice | null;
  /** Soft skip remaining questions — always land on Overview setup. */
  exploreFirst?: boolean;
};

/**
 * Append `from=onboarding` without dropping existing query params.
 */
export function withOnboardingHandoffQuery(path: string): string {
  const q = path.indexOf("?");
  const base = q >= 0 ? path.slice(0, q) : path;
  const search = q >= 0 ? path.slice(q + 1) : "";
  const params = new URLSearchParams(search);
  params.set("from", "onboarding");
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}

/**
 * First-file path after launch CTA — full Import page (not Overview panel).
 * Household primes cash mode; portfolio/unified stay content-driven default.
 */
export function resolveOnboardingImportPath(
  captainFocus?: CaptainFocus | null,
): string {
  const mode = captainFocus === "household" ? "cash" : "portfolio";
  return withOnboardingHandoffQuery(importWizardHrefWithMode(mode));
}

/**
 * Resolve where the launch CTA goes after preferences complete.
 * Always Overview with Einrichten open — import / first expense live there.
 * `portfolioChoice` is accepted for back-compat and ignored.
 */
export function resolveOnboardingHandoffRedirect(
  _input: OnboardingHandoffInput = {},
): string {
  return ONBOARDING_HANDOFF_PATH;
}

/** Query flag set by preference-wizard handoff. */
export function isOnboardingHandoffQuery(
  from: string | null | undefined,
): boolean {
  return from === "onboarding";
}
