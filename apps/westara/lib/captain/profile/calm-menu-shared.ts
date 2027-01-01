/** Rules for the calm account and help menus (Ops switch `calmOnboardingEnabled`). */

import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";
import type { HouseholdChromeSnapshot } from "@/lib/household/household-chrome-shared";

export type CalmPlanLabel = "free" | "solo" | "family" | "soloTrial";

/** Plan named under the household. Null on self-hosted, which has no plans. */
export function resolveCalmPlanLabel(input: {
  isSaas: boolean;
  entitlements: Pick<EntitlementSnapshot, "planId" | "billingMode"> | null;
}): CalmPlanLabel | null {
  if (!input.isSaas || !input.entitlements) return null;
  if (input.entitlements.billingMode === "trial") return "soloTrial";
  switch (input.entitlements.planId) {
    case "saas_free":
      return "free";
    case "saas_pro":
      return "solo";
    case "saas_family":
      return "family";
    default:
      return null;
  }
}

/** The plan belongs to the household owner; Family has nothing above it. */
export function offersCalmUpgrade(input: {
  plan: CalmPlanLabel | null;
  household: Pick<HouseholdChromeSnapshot, "isInvitedMember"> | null;
}): boolean {
  if (!input.plan || input.plan === "family") return false;
  return input.household?.isInvitedMember !== true;
}

/** Only the owner invites. The household page explains a plan that cannot. */
export function offersCalmInvite(
  household: Pick<
    HouseholdChromeSnapshot,
    "actorRole" | "isInvitedMember"
  > | null,
): boolean {
  return household?.actorRole === "owner" && !household.isInvitedMember;
}
