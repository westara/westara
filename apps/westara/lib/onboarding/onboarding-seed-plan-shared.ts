/**
 * Pure onboarding seed plan — structural account shells only.
 * Demo/sample budget seed has been removed (Beispieldaten phase-out complete).
 * Which shells (if any) come from Ops starter-account policy.
 */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import {
  coercePortfolioChoice,
  type OnboardingIntent,
  resolveOnboardingIntent,
} from "@/lib/onboarding/onboarding-intent-shared";
import type { OnboardingPortfolioChoice } from "@/lib/onboarding/onboarding-shared";
import {
  DEFAULT_STARTER_SHELL_PRESET,
  DEFAULT_STARTER_SHELLS_MATCH_FOCUS,
  normalizeStarterCurrency,
  normalizeStarterLocale,
  normalizeStarterShellPreset,
  type StarterAccountSeedId,
  type StarterShellPreset,
  starterSeedIdsForPolicy,
} from "@/lib/onboarding/starter-accounts-shared";

export type OnboardingSeedPlanInput = {
  captainFocus: CaptainFocus;
  portfolioChoice: OnboardingPortfolioChoice | string;
  /** Profile base currency — shells use this when valid ISO-4217. */
  baseCurrency?: string;
  /** UI locale for shell display names (en|de). */
  locale?: string | null;
  /** Ops preset — omitted / unknown → off (empty Accounts). */
  starterShells?: StarterShellPreset | string | null;
  /** Trim the preset to captain focus. Default true. */
  matchFocus?: boolean | null;
};

export type OnboardingSeedPlan = {
  portfolioChoice: OnboardingPortfolioChoice;
  intent: OnboardingIntent;
  starterShells: StarterShellPreset;
  matchFocus: boolean;
  starterSeedIds: readonly StarterAccountSeedId[];
  nativeCurrency: string;
  locale: CaptainLocale;
};

/**
 * Resolve the seed plan for a completion request.
 * Only structural shells — never demo budget/watchlist.
 * Default policy is off (no shells).
 */
export function buildOnboardingSeedPlan(
  input: OnboardingSeedPlanInput,
): OnboardingSeedPlan {
  const portfolioChoice = coercePortfolioChoice(input.portfolioChoice);
  const intent = resolveOnboardingIntent(input.captainFocus, portfolioChoice);
  const starterShells = normalizeStarterShellPreset(
    input.starterShells ?? DEFAULT_STARTER_SHELL_PRESET,
  );
  const matchFocus = input.matchFocus ?? DEFAULT_STARTER_SHELLS_MATCH_FOCUS;
  const starterSeedIds = starterSeedIdsForPolicy({
    preset: starterShells,
    matchFocus,
    focus: input.captainFocus,
  });

  return {
    portfolioChoice,
    intent,
    starterShells,
    matchFocus,
    starterSeedIds,
    nativeCurrency: normalizeStarterCurrency(input.baseCurrency),
    locale: normalizeStarterLocale(input.locale),
  };
}
