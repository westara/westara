/** Client-safe plan badge for the onboarding launch summary. */

import type { PlanId } from "@/lib/entitlements/catalog-shared";

export type OnboardingPlanBadge = "free" | "solo" | "family" | "sovereign";

export function resolveOnboardingPlanBadge(
  planId?: PlanId | string | null,
): OnboardingPlanBadge {
  if (planId === "saas_family") return "family";
  if (planId === "saas_pro") return "solo";
  if (planId === "sovereign_full" || planId === "sovereign_supporter") {
    return "sovereign";
  }
  return "free";
}
