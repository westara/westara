/** Client-safe paths for the read-only sample overview after onboarding. */

import {
  type ImportWizardMode,
  type ImportWizardScope,
  importWizardHrefWithMode,
} from "@/lib/captain/import/import-wizard-shared";
import { withOnboardingHandoffQuery } from "@/lib/onboarding/onboarding-handoff-shared";

export const SAMPLE_OVERVIEW_PATH = "/sample-overview" as const;

/** Link target; `fromOnboarding` remembers the import page as the way back. */
export function sampleOverviewHref(
  fromOnboarding: boolean,
  mode: ImportWizardMode = "portfolio",
  scope: ImportWizardScope = "auto",
): string {
  if (!fromOnboarding) return SAMPLE_OVERVIEW_PATH;
  // Same query as the import page it returns to.
  const { search } = new URL(
    importWizardHrefWithMode(mode, scope),
    "http://local",
  );
  return withOnboardingHandoffQuery(`${SAMPLE_OVERVIEW_PATH}${search}`);
}

/** Where "Start with my own data" goes: the import page or the overview. */
export function sampleOverviewExitHref(
  fromOnboarding: boolean,
  mode: ImportWizardMode = "portfolio",
  scope: ImportWizardScope = "auto",
): string {
  return fromOnboarding
    ? withOnboardingHandoffQuery(importWizardHrefWithMode(mode, scope))
    : "/bridge";
}
