import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { isStripeConfigured } from "@/lib/billing/config";
import { getAiMonthlyCreditsUsageForScope } from "@/lib/captain/ai/ai-assistant";
import { LOGBOOK_CASH_SYMBOLS } from "@/lib/captain/pricing/cash-symbol-shared";
import { withServiceDb } from "@/lib/db";
import { holdings, households, watchlist } from "@/lib/db/schema";
import {
  type AiMonthlyQuotaScope,
  aiMonthlyQuotaScope,
  aiMonthlyResetAt,
  type QuotaKey,
} from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForHousehold } from "@/lib/entitlements/resolve";
import { assertHouseholdMember } from "@/lib/household/access";
import { countPendingInvitesForHousehold } from "@/lib/household/invites";
import { countHouseholdMembers } from "@/lib/household/members";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export type HouseholdUsageMetric = {
  key: QuotaKey;
  label: string;
  used: number;
  limit: number;
  /** max_ai_messages_month: "household" = Family shared pool, "user" = per person. */
  scope?: AiMonthlyQuotaScope;
  /** max_ai_messages_month: ISO reset instant (1st, 00:00 UTC). */
  resetsAt?: string;
};

export type HouseholdUsageSnapshot = {
  metrics: HouseholdUsageMetric[];
  stripeConfigured: boolean;
  subscriptionStatus: string | null;
};

export async function getHouseholdUsage(
  actorUserId: string,
  householdId: string,
): Promise<HouseholdUsageSnapshot> {
  await assertHouseholdMember(actorUserId, householdId);
  await ensurePlatformRuntimeSettingsLoaded();

  const [
    billing,
    memberCount,
    pendingInviteCount,
    symbolCount,
    watchlistCount,
    entitlements,
  ] = await Promise.all([
    loadBillingStatus(householdId),
    countHouseholdMembers(householdId),
    countPendingInvitesForHousehold(householdId),
    countOwnerSymbols(householdId),
    countOwnerWatchlist(householdId),
    getEntitlementsForHousehold(householdId, actorUserId),
  ]);

  // Family: shared household pool (same for every member); Solo: this person.
  const aiScope = aiMonthlyQuotaScope(entitlements);
  const aiUsed = await getAiMonthlyCreditsUsageForScope(
    actorUserId,
    aiScope,
    householdId,
  );

  const memberSlotsUsed = memberCount + pendingInviteCount;

  return {
    metrics: [
      {
        key: "max_household_members",
        label: "max_household_members",
        used: memberSlotsUsed,
        limit: -1,
      },
      {
        key: "max_symbols",
        label: "max_symbols",
        used: symbolCount,
        limit: -1,
      },
      {
        key: "max_watchlist_items",
        label: "max_watchlist_items",
        used: watchlistCount,
        limit: -1,
      },
      {
        key: "max_ai_messages_month",
        label: "max_ai_messages_month",
        used: aiUsed,
        limit: -1,
        scope: aiScope,
        resetsAt: aiMonthlyResetAt().toISOString(),
      },
    ],
    stripeConfigured: isStripeConfigured(),
    subscriptionStatus: billing?.subscriptionStatus ?? null,
  };
}

async function loadHouseholdOwnerId(
  householdId: string,
): Promise<string | null> {
  const [row] = await withServiceDb(async (db) =>
    db
      .select({ ownerId: households.ownerId })
      .from(households)
      .where(eq(households.id, householdId))
      .limit(1),
  );
  return row?.ownerId ?? null;
}

async function loadBillingStatus(householdId: string) {
  const { householdBilling } = await import("@/lib/db/entitlements-schema");
  const [row] = await withServiceDb(async (db) =>
    db
      .select({
        subscriptionStatus: householdBilling.subscriptionStatus,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1),
  );
  return row ?? null;
}

async function countOwnerSymbols(householdId: string): Promise<number> {
  const ownerId = await loadHouseholdOwnerId(householdId);
  if (!ownerId) return 0;

  const cashSymbols = sql.join(
    [...LOGBOOK_CASH_SYMBOLS].map((symbol) => sql`${symbol}`),
    sql`, `,
  );
  return withServiceDb(async (db) => {
    const [holdingsRow] = await db
      .select({
        count: sql<number>`count(distinct ${holdings.symbol})::int`,
      })
      .from(holdings)
      .where(
        and(
          eq(holdings.userId, ownerId),
          sql`upper(trim(${holdings.symbol})) not in (${cashSymbols})`,
        ),
      );

    return holdingsRow?.count ?? 0;
  });
}

async function countOwnerWatchlist(householdId: string): Promise<number> {
  const ownerId = await loadHouseholdOwnerId(householdId);
  if (!ownerId) return 0;

  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(watchlist)
      .where(eq(watchlist.userId, ownerId));
    return row?.count ?? 0;
  });
}

export function applyUsageLimits(
  metrics: HouseholdUsageMetric[],
  limits: Record<QuotaKey, number>,
): HouseholdUsageMetric[] {
  return metrics.map((metric) => ({
    ...metric,
    limit: limits[metric.key] ?? metric.limit,
  }));
}
