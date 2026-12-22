import "server-only";

import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";

/**
 * First real-data activation signal (import / budget actual / logbook).
 * Sample-data sandbox was removed — still useful for retention analytics.
 */
export async function recordRealDataActivation(
  userId: string,
  source: "import" | "budget_actual" | "logbook",
): Promise<void> {
  logOnboardingAnalytics("onboarding.activation.real_data", {
    userId,
    source,
  });
}
