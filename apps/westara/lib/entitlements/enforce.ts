import "server-only";

import { cache } from "react";

import { isSovereign } from "@/lib/deployment/mode";
import { EntitlementError } from "@/lib/entitlements/access";
import type { FeatureKey, QuotaKey } from "@/lib/entitlements/catalog-shared";
import {
  type AiMonthlyQuotaScope,
  aiMonthlyQuotaScope,
  aiMonthlyResetAt,
  canConsumeSnapshotQuota,
  getQuotaLimit,
  hasFeatureAccess,
} from "@/lib/entitlements/catalog-shared";
import { aiMonthlyLimitFallbackMessage } from "@/lib/entitlements/error-payload-shared";
import {
  getHouseholdForDataScope,
  getPrimaryHouseholdForUser,
} from "@/lib/entitlements/household";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";

export async function resolveHouseholdEntitlements(
  userId: string,
  householdId: string,
) {
  return getEntitlementsForHousehold(householdId, userId);
}

/** Household-scoped feature gate — no-op on sovereign (all features enabled). */
export async function assertHouseholdFeature(
  userId: string,
  householdId: string,
  feature: FeatureKey,
): Promise<void> {
  if (isSovereign()) return;

  const snapshot = await resolveHouseholdEntitlements(userId, householdId);
  if (!hasFeatureAccess(snapshot, feature)) {
    throw new EntitlementError(
      "FEATURE_LOCKED",
      `Feature not available on your plan: ${feature}`,
      { feature },
    );
  }
}

/**
 * Household-scoped quota gate — no-op on sovereign.
 * Limits are inclusive: pass usage BEFORE the action plus the `amount` the
 * action consumes; allowed while `currentUsage + amount <= limit`.
 */
export async function assertHouseholdQuota(
  userId: string,
  householdId: string,
  quota: QuotaKey,
  currentUsage: number,
  amount = 1,
): Promise<void> {
  if (isSovereign()) return;

  const snapshot = await resolveHouseholdEntitlements(userId, householdId);
  if (!canConsumeSnapshotQuota(snapshot, quota, currentUsage, amount)) {
    const limit = getQuotaLimit(snapshot, quota);
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      `Plan limit reached for ${quota} (${currentUsage}/${limit})`,
      { quota },
    );
  }
}

/**
 * Uses the captain data-scope household (invited Family), not solo bootstrap.
 * Aligns feature gates with getEntitlementsForUser.
 */
export async function assertPrimaryHouseholdFeature(
  userId: string,
  feature: FeatureKey,
): Promise<void> {
  if (isSovereign()) return;

  const household = await resolveDataScopeHousehold(userId);
  if (!household) {
    throw new EntitlementError(
      "FEATURE_LOCKED",
      "Complete household setup to use this feature.",
      { feature },
    );
  }
  await assertHouseholdFeature(userId, household.id, feature);
}

/** Same inclusive semantics as {@link assertHouseholdQuota}. */
export async function assertPrimaryHouseholdQuota(
  userId: string,
  quota: QuotaKey,
  currentUsage: number,
  amount = 1,
): Promise<void> {
  if (isSovereign()) return;

  const household = await resolveDataScopeHousehold(userId);
  if (!household) {
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      "Complete household setup to use this feature.",
      { quota },
    );
  }
  await assertHouseholdQuota(userId, household.id, quota, currentUsage, amount);
}

/**
 * Data-scope household (invited Family) with fallback to the primary household
 * — the household every primary-household gate (incl. AI limits) checks.
 * Usage/billing displays must use this too so members see the same numbers.
 */
export const resolveDataScopeHousehold = cache(
  async (userId: string) =>
    (await getHouseholdForDataScope(userId)) ??
    (await getPrimaryHouseholdForUser(userId)),
);

/** {@link resolveDataScopeHousehold} plus its entitlements. */
export async function resolveDataScopeHouseholdEntitlements(userId: string) {
  const household = await resolveDataScopeHousehold(userId);
  if (!household) return null;
  const snapshot = await resolveHouseholdEntitlements(userId, household.id);
  return { household, snapshot };
}

/**
 * SaaS monthly AI credit gate. Resolves the data-scope household (fallback
 * primary) like the other gates, so invited Family members use Family rules.
 * Family: usage is the shared household pool; Solo/trial: this user's usage.
 * Inclusive: allowed while used + cost <= limit. `loadUsage` returns credits
 * used this calendar month (UTC) for the given scope.
 */
export async function assertPrimaryHouseholdAiMonthlyBudget(
  userId: string,
  cost: number,
  loadUsage: (
    scope: AiMonthlyQuotaScope,
    householdId: string,
  ) => Promise<number>,
): Promise<void> {
  if (isSovereign()) return;

  const quota: QuotaKey = "max_ai_messages_month";
  const resolved = await resolveDataScopeHouseholdEntitlements(userId);
  if (!resolved) {
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      "Complete household setup to use this feature.",
      { quota },
    );
  }

  const { household, snapshot } = resolved;
  const limit = getQuotaLimit(snapshot, quota);
  // Limit 0 (Free / expired trial) keeps the upgrade path, not the monthly notice.
  if (limit === 0) {
    throw new EntitlementError(
      "QUOTA_EXCEEDED",
      `Plan limit reached for ${quota} (0/0)`,
      { quota },
    );
  }

  const scope = aiMonthlyQuotaScope(snapshot);
  const used = await loadUsage(scope, household.id);
  if (!canConsumeSnapshotQuota(snapshot, quota, used, cost)) {
    const resetsAt = aiMonthlyResetAt();
    throw new EntitlementError(
      "AI_MONTHLY_LIMIT_REACHED",
      aiMonthlyLimitFallbackMessage(scope, resetsAt),
      { quota, scope, resetsAt: resetsAt.toISOString() },
    );
  }
}

export function entitlementHttpStatus(error: EntitlementError): number {
  return error.code === "QUOTA_EXCEEDED" ||
    error.code === "AI_MONTHLY_LIMIT_REACHED"
    ? 429
    : 403;
}

/** Budget AI scenarios + bank statement import gate (SaaS). Not War Room. */
export async function assertBudgetIntelligenceFeature(
  userId: string,
): Promise<void> {
  await assertPrimaryHouseholdFeature(userId, "budget_intelligence");
}

/**
 * Stock War Room + watchlist pulse/deep scan (SaaS).
 * Uses `ai_chat` — same plan gate as Grok chat — not budget intelligence.
 */
export async function assertStockIntelligenceFeature(
  userId: string,
): Promise<void> {
  await assertPrimaryHouseholdFeature(userId, "ai_chat");
}
