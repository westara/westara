import "server-only";

import { logOnboardingAnalytics } from "@/lib/onboarding/onboarding-analytics";

/**
 * First real-data activation signal (import / account a person added /
 * budget actual / logbook). Accounts from connectors and seeds do not count.
 * Sample-data sandbox was removed — still useful for retention analytics.
 */
export async function recordRealDataActivation(
  userId: string,
  source: "import" | "account" | "budget_actual" | "logbook",
): Promise<void> {
  logOnboardingAnalytics("onboarding.activation.real_data", {
    userId,
    source,
  });
}
