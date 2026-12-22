import "server-only";

import { eq } from "drizzle-orm";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { expireCompedPlanIfNeeded } from "@/lib/billing/comped-plan";
import { isCompedBillingMode } from "@/lib/billing/comped-plan-shared";
import { expireSignupTrialIfNeeded } from "@/lib/billing/signup-trial";
import { isSignupTrialBillingMode } from "@/lib/billing/signup-trial-shared";
import { effectiveSaasPlanIdForEntitlements } from "@/lib/billing/subscription-sync-shared";
import { withServiceDb, withUserDb } from "@/lib/db";
import {
  householdBilling,
  householdEntitlementOverrides,
} from "@/lib/db/entitlements-schema";
import { getDeploymentMode } from "@/lib/deployment/mode";
import {
  type BillingMode,
  type EntitlementSnapshot,
  FEATURE_KEYS,
  type FeatureKey,
  type PlanId,
  QUOTA_KEYS,
  type QuotaKey,
} from "@/lib/entitlements/catalog-shared";
import {
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
  parsePlanId,
} from "@/lib/entitlements/household";
import {
  type EntitlementOverrideMap,
  mergeEntitlements,
} from "@/lib/entitlements/merge-shared";

function parseOverrideValue(
  key: string,
  value: unknown,
): boolean | number | undefined {
  if (FEATURE_KEYS.includes(key as FeatureKey)) {
    return typeof value === "boolean" ? value : undefined;
  }
  if (QUOTA_KEYS.includes(key as QuotaKey)) {
    const n = typeof value === "number" ? value : Number(value);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

async function loadOverrides(
  householdId: string,
  userId: string,
): Promise<EntitlementOverrideMap> {
  return withUserDb(userId, async (db) => {
    const rows = await db
      .select()
      .from(householdEntitlementOverrides)
      .where(eq(householdEntitlementOverrides.householdId, householdId));

    const overrides: EntitlementOverrideMap = {};
    for (const row of rows) {
      const parsed = parseOverrideValue(row.entitlementKey, row.value);
      if (parsed === undefined) continue;
      overrides[row.entitlementKey as FeatureKey | QuotaKey] = parsed;
    }
    return overrides;
  });
}

function parseBillingMode(value: string | null | undefined): BillingMode {
  if (isSignupTrialBillingMode(value)) return "trial";
  if (isCompedBillingMode(value)) return "comped";
  if (value === "donation") return "donation";
  if (value === "subscription") return "subscription";
  return "none";
}

async function loadBillingPlan(householdId: string): Promise<{
  planId: PlanId;
  billingMode: BillingMode;
  supporterTier: EntitlementSnapshot["supporterTier"];
  trialEndsAt: string | null;
} | null> {
  await expireCompedPlanIfNeeded(householdId);
  await expireSignupTrialIfNeeded(householdId);

  return withServiceDb(async (db) => {
    const [row] = await db
      .select({
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        supporterTier: householdBilling.supporterTier,
        subscriptionStatus: householdBilling.subscriptionStatus,
        compedUntil: householdBilling.compedUntil,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);

    if (!row) return null;

    const tier = row.supporterTier;
    const supporterTier: EntitlementSnapshot["supporterTier"] =
      tier === "one_time" || tier === "recurring" ? tier : "none";

    const effective =
      effectiveSaasPlanIdForEntitlements({
        planId: row.planId,
        billingMode: row.billingMode,
        subscriptionStatus: row.subscriptionStatus,
      }) ?? parsePlanId(row.planId);

    const billingMode = parseBillingMode(row.billingMode);

    return {
      planId: effective,
      billingMode,
      supporterTier,
      trialEndsAt:
        billingMode === "trial"
          ? (row.compedUntil?.toISOString() ?? null)
          : null,
    };
  });
}

/**
 * Deduped per RSC render via React `cache` (no-op in route handlers, where no
 * render dispatcher exists). Safe because expiry writes run before the read.
 */
export const getEntitlementsForHousehold = cache(
  async function resolveHouseholdSnapshot(
    householdId: string,
    userId: string,
  ): Promise<EntitlementSnapshot> {
    const [billing, overrides] = await Promise.all([
      loadBillingPlan(householdId),
      loadOverrides(householdId, userId),
    ]);

    const mode = getDeploymentMode();
    const planId =
      billing?.planId ??
      (mode === "sovereign" ? "sovereign_full" : "saas_free");

    return mergeEntitlements({
      mode,
      planId,
      overrides,
      supporterTier: billing?.supporterTier,
      billingMode: billing?.billingMode,
      trialEndsAt: billing?.trialEndsAt,
    });
  },
);

export async function getEntitlementsForUser(
  userId: string,
): Promise<EntitlementSnapshot | null> {
  if (process.env.NODE_ENV === "test") {
    return _getEntitlementsForUserImpl(userId);
  }
  try {
    return await unstable_cache(
      async (u: string) => _getEntitlementsForUserImpl(u),
      ["entitlements"],
      { revalidate: 60, tags: [`entitlements-${userId}`] },
    )(userId);
  } catch (error) {
    console.error("[entitlements] resolve user", error);
    return _getEntitlementsForUserImpl(userId).catch(() => null);
  }
}

async function _getEntitlementsForUserImpl(
  userId: string,
): Promise<EntitlementSnapshot | null> {
  // Align with captain data scope: invited Family members must inherit the
  // shared household plan, not their solo bootstrap saas_free household.
  const household =
    (await getHouseholdForDataScope(userId)) ??
    (await getPrimaryHouseholdForUser(userId));
  if (!household) return null;
  return getEntitlementsForHousehold(household.id, userId);
}
