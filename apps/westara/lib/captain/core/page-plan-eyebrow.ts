import "server-only";

import { getTranslations } from "next-intl/server";
import { cache } from "react";

import { isSignupTrialBillingMode } from "@/lib/billing/signup-trial-shared";
import {
  applyPlanLabelToFamilyEyebrow,
  applyTrialToPlanEyebrow,
} from "@/lib/captain/core/page-plan-eyebrow-shared";
import { getUserEntitlements } from "@/lib/entitlements/access";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { getPlanDefinition } from "@/lib/entitlements/plans-shared";
import { householdPlanLabelKey } from "@/lib/household/household-billing-copy-shared";

export { applyPlanLabelToFamilyEyebrow };

/** Localized Solo / Familie / Free (or Sovereign) for page-shell eyebrows.
 * Signup trial appends Trial (Solo Trial / Solo-Test). */
export const getCaptainPlanEyebrowLabel = cache(
  async (userId: string): Promise<string> => {
    const snapshot = await getUserEntitlements(userId);
    const key = householdPlanLabelKey(snapshot.planId);
    const t = await getTranslations("household.billing");
    const planLabel = key
      ? t(`plans.${key}`)
      : catalogPlanEyebrowLead(snapshot.planId);
    return applyTrialToPlanEyebrow(
      planLabel,
      String(t.raw("trialEyebrow") || "{plan} Trial"),
      isSignupTrialBillingMode(snapshot.billingMode),
    );
  },
);

function catalogPlanEyebrowLead(planId: PlanId): string {
  const catalog = getPlanDefinition(planId).label;
  return catalog.split(/\s+[—–-]\s+/u)[0]?.trim() || catalog;
}
