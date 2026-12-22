/** Client-safe onboarding intent and wizard defaults by captain focus. */

import {
  type CaptainFocus,
  DEFAULT_CAPTAIN_FOCUS,
} from "@/lib/captain/core/captain-focus-shared";
import type { OnboardingPortfolioChoice } from "@/lib/onboarding/onboarding-shared";

export type OnboardingIntent = "import_first" | "empty_start";

/** Portfolio step option order — unused in the wizard (Daten rail removed). */
export function resolvePortfolioOptionOrder(
  _focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): OnboardingPortfolioChoice[] {
  return ["import", "fresh"];
}

/** Empty-start — Einrichten owns import vs manual. */
export function resolveDefaultPortfolioChoice(
  _focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): OnboardingPortfolioChoice {
  return "fresh";
}

export function portfolioOptionMeta(
  focus: CaptainFocus,
  id: OnboardingPortfolioChoice,
): { recommended: boolean; caution: boolean } {
  const order = resolvePortfolioOptionOrder(focus);
  return {
    recommended: order[0] === id,
    caution: id === "fresh",
  };
}

export function resolveOnboardingIntent(
  _focus: CaptainFocus,
  portfolioChoice: OnboardingPortfolioChoice,
): OnboardingIntent {
  if (portfolioChoice === "import") return "import_first";
  return "empty_start";
}

/** Coerce legacy clients that still send `demo`. */
export function coercePortfolioChoice(
  value: string | null | undefined,
): OnboardingPortfolioChoice {
  if (value === "import") return "import";
  return "fresh";
}
