import { splitPlanPriceLine } from "@captain/marketing-shared/plan-price-display-shared";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";

/** `referralRewards` flag value. Only an explicit "true"/"1" turns it on. */
export function isReferralRewardsFlagOn(raw: string | undefined): boolean {
  const v = raw?.trim().toLowerCase();
  return v === "true" || v === "1";
}

/**
 * Monthly price from the plan catalog line
 * (`auth.pricing.plans.<id>.priceFallback`, e.g. "€12.99/mo · €99/yr").
 */
export function monthlyPriceFromPlanLine(line: string): string {
  return splitPlanPriceLine(line).hero;
}

/** Held-credit line: Free and Solo trial users only. */
export function isReferralRewardPending(
  snapshot: Pick<EntitlementSnapshot, "planId" | "billingMode"> | null,
): boolean {
  if (!snapshot) return false;
  return snapshot.planId === "saas_free" || snapshot.billingMode === "trial";
}

/** Teilnahmebedingungen URL. Unset/empty = terms link hidden. */
export const REFERRAL_TERMS_URL: string | undefined =
  process.env.NEXT_PUBLIC_REFERRAL_TERMS_URL?.trim() || undefined;
