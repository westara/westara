"use client";

import { useSyncExternalStore } from "react";

import {
  readNavHintsDismissed,
  sidebarNavHintsVisible,
  subscribeNavHints,
} from "@/lib/captain/nav/nav-hints-shared";

/** First-week nav hints — onboarding window minus user dismiss. Demo households stay quiet. */
export function useNavHintsEligibility(
  onboardingCompletedAt: string | null | undefined,
  demoHousehold = false,
): boolean {
  const hintsDismissed = useSyncExternalStore(
    subscribeNavHints,
    readNavHintsDismissed,
    // Assume dismissed during SSR so hints do not paint then disappear on hydrate.
    () => true,
  );
  return sidebarNavHintsVisible({
    completedAt: onboardingCompletedAt,
    dismissed: hintsDismissed,
    demoHousehold,
  });
}
