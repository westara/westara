import "server-only";

import { and, eq, gte, inArray, ne, or, sql } from "drizzle-orm";
import { isFiatAccountCurrency } from "@/lib/captain/accounts/account-currency-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/cash-symbol-shared";
import { withOwnerDb } from "@/lib/db";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import {
  accounts,
  btcWatchConnections,
  budgetEntries,
  budgetTransactions,
  holdings,
  householdMembers,
  households,
} from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { logger } from "@/lib/logger";
import {
  type ActivationStatsSnapshot,
  type ActivationTenantFlags,
  buildActivationStatsSnapshot,
  clampActivationStatsCohortDays,
  DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
} from "@/lib/ops/activation-stats-shared";
import { isExcludedFromRealMetrics } from "@/lib/ops/fixture-tenant-shared";

/**
 * Marketing Ops — aggregate setup funnel from derived booleans only.
 * Owner DB (FORCE RLS bypass). Never returns balances, keys, or emails.
 */
export async function getMarketingActivationStats(options?: {
  cohortDays?: number;
  now?: Date;
}): Promise<ActivationStatsSnapshot> {
  const cohortDays = clampActivationStatsCohortDays(
    options?.cohortDays ?? DEFAULT_ACTIVATION_STATS_COHORT_DAYS,
  );
  const now = options?.now ?? new Date();
  const cohortStart = new Date(now);
  cohortStart.setUTCDate(cohortStart.getUTCDate() - cohortDays);

  try {
    const rows = await withOwnerDb(async (db) => {
      // Cohort: profile created in window (first product entry proxy).
      const cohortUsers = await db
        .select({
          userId: users.id,
          email: users.email,
          onboardingCompletedAt: profiles.onboardingCompletedAt,
          createdAt: profiles.createdAt,
        })
        .from(users)
        .innerJoin(profiles, eq(profiles.id, users.id))
        .where(gte(profiles.createdAt, cohortStart));

      const real = cohortUsers.filter(
        (u) =>
          !isExcludedFromRealMetrics(u.email, {
            includeSharedE2eCaptain: true,
          }),
      );
      if (real.length === 0) return [] as ActivationTenantFlags[];

      const userIds = real.map((u) => u.userId);

      const [
        bankRows,
        accountRows,
        brokerRows,
        btcRows,
        memberRows,
        ownerHouseholds,
        billingRows,
        settingsRows,
        budgetPlanRows,
      ] = await Promise.all([
        db
          .selectDistinct({ userId: budgetTransactions.userId })
          .from(budgetTransactions)
          .where(inArray(budgetTransactions.userId, userIds)),
        // Containers step proxy: any active account shell (no balances read).
        db
          .selectDistinct({ userId: accounts.userId })
          .from(accounts)
          .where(
            and(inArray(accounts.userId, userIds), eq(accounts.isActive, true)),
          ),
        // Broker/portfolio proxy: real investment holdings only (exclude cash
        // and currency balance rows such as checking first-balance snapshots).
        db
          .selectDistinct({
            userId: holdings.userId,
            symbol: holdings.symbol,
          })
          .from(holdings)
          .where(
            and(
              inArray(holdings.userId, userIds),
              ne(holdings.assetClass, "cash"),
              sql`${holdings.quantity}::numeric <> 0`,
            ),
          ),
        // Match product setup: active or error (not disconnected).
        db
          .selectDistinct({ userId: btcWatchConnections.userId })
          .from(btcWatchConnections)
          .where(
            and(
              inArray(btcWatchConnections.userId, userIds),
              or(
                eq(btcWatchConnections.status, "active"),
                eq(btcWatchConnections.status, "error"),
              ),
            ),
          ),
        // Family: household with more than one member (owner + partner).
        // Note: product also treats pending invites as done; Ops counts live members only.
        db
          .select({
            householdId: householdMembers.householdId,
            memberCount: sql<number>`count(*)::int`,
          })
          .from(householdMembers)
          .groupBy(householdMembers.householdId)
          .having(sql`count(*) > 1`),
        db
          .select({
            ownerId: households.ownerId,
            householdId: households.id,
          })
          .from(households)
          .where(inArray(households.ownerId, userIds)),
        // Plan by household — full table is small; filter not required for correctness.
        db
          .select({
            householdId: householdBilling.householdId,
            planId: householdBilling.planId,
          })
          .from(householdBilling),
        db
          .select({
            userId: userSettings.userId,
            focus: userSettings.captainFocus,
            dismissedAt: userSettings.setupDismissedAt,
            coreAt: userSettings.setupCoreCompletedAt,
            cardAt: userSettings.setupCardSeenAt,
            reopenCount: userSettings.setupReopenCount,
            ctaSteps: userSettings.setupCtaSteps,
          })
          .from(userSettings)
          .where(inArray(userSettings.userId, userIds)),
        db
          .selectDistinct({ userId: budgetEntries.userId })
          .from(budgetEntries)
          .where(
            and(
              inArray(budgetEntries.userId, userIds),
              sql`${budgetEntries.planned}::numeric > 0`,
            ),
          ),
      ]);

      const bankSet = new Set(bankRows.map((r) => r.userId));
      const accountsSet = new Set(accountRows.map((r) => r.userId));
      const brokerSet = new Set(
        brokerRows
          .filter(
            (r) =>
              !isLogbookCashSymbol(r.symbol) &&
              !isFiatAccountCurrency(r.symbol),
          )
          .map((r) => r.userId),
      );
      const btcSet = new Set(btcRows.map((r) => r.userId));

      const multiMemberHouseholds = new Set(
        memberRows.map((r) => r.householdId),
      );
      const ownerHouseholdId = new Map(
        ownerHouseholds.map((r) => [r.ownerId, r.householdId]),
      );
      const planByHousehold = new Map(
        billingRows.map((r) => [r.householdId, r.planId]),
      );
      const settingsByUser = new Map(
        settingsRows.map((row) => [row.userId, row]),
      );
      const budgetSet = new Set(budgetPlanRows.map((row) => row.userId));

      return real.map((u): ActivationTenantFlags => {
        const hhId = ownerHouseholdId.get(u.userId);
        const planId =
          (hhId ? planByHousehold.get(hhId) : undefined) ?? "saas_free";
        const hasInvite = hhId != null && multiMemberHouseholds.has(hhId);
        const settings = settingsByUser.get(u.userId);
        const focus =
          settings?.focus === "household" ||
          settings?.focus === "portfolio" ||
          settings?.focus === "unified"
            ? settings.focus
            : "unified";
        const ctaSteps = Array.isArray(settings?.ctaSteps)
          ? settings.ctaSteps.filter((step) => typeof step === "string")
          : [];
        return {
          hasAccounts: accountsSet.has(u.userId),
          hasBank: bankSet.has(u.userId),
          hasBudget: budgetSet.has(u.userId),
          hasBroker: brokerSet.has(u.userId),
          hasInvite,
          hasBtcWatch: btcSet.has(u.userId),
          onboardingCompleted: u.onboardingCompletedAt != null,
          planId,
          focus,
          createdAt: u.createdAt?.toISOString() ?? null,
          coreCompletedAt: settings?.coreAt?.toISOString() ?? null,
          dismissed: settings?.dismissedAt != null,
          cardSeen: settings?.cardAt != null,
          ctaSteps,
          reopenCount: settings?.reopenCount ?? 0,
        };
      });
    });

    return buildActivationStatsSnapshot({
      cohortDays,
      asOf: now,
      rows,
    });
  } catch (error) {
    logger.error("ops.activation_stats_failed", {
      message: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
}

/** @internal test helper — re-export pure clamp */
export { clampActivationStatsCohortDays };
