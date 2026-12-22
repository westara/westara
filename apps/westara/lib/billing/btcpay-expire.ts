import "server-only";

import { and, eq, isNotNull, lt, or, sql } from "drizzle-orm";
import { logBillingSubscriptionTransition } from "@/lib/billing/billing-analytics";
import {
  BTCPAY_DEFAULT_GRACE_DAYS,
  btcpayGraceDeadline,
} from "@/lib/billing/btcpay-shared";
import {
  getBtcpayGraceDays,
  isSubscriptionBillingEnabled,
} from "@/lib/billing/config";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { notDemoHouseholdSql } from "@/lib/demo/not-demo-tenant-sql";
import { parsePlanId } from "@/lib/entitlements/household";
import { revalidateEntitlementsForHousehold } from "@/lib/entitlements/invalidate-entitlements-cache";
import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

export type BtcpayExpireResult = {
  scanned: number;
  markedPastDue: number;
  expiredToFree: number;
  errors: number;
};

function graceDaysFromPolicy(): number {
  const n = getBtcpayGraceDays();
  if (!Number.isFinite(n) || n < 0 || n > 30) return BTCPAY_DEFAULT_GRACE_DAYS;
  return n;
}

/**
 * Domain clock for BTCPay rail: after period end + grace → past_due;
 * after another grace window → saas_free / none.
 */
export async function runBtcpayExpirePass(
  now = new Date(),
): Promise<BtcpayExpireResult> {
  const result: BtcpayExpireResult = {
    scanned: 0,
    markedPastDue: 0,
    expiredToFree: 0,
    errors: 0,
  };

  await ensurePlatformRuntimeSettingsLoaded();

  if (!isSubscriptionBillingEnabled()) {
    return result;
  }

  const grace = graceDaysFromPolicy();

  const candidates = await withServiceDb(async (db) =>
    db
      .select({
        householdId: householdBilling.householdId,
        planId: householdBilling.planId,
        subscriptionStatus: householdBilling.subscriptionStatus,
        currentPeriodEnd: householdBilling.currentPeriodEnd,
      })
      .from(householdBilling)
      .where(
        and(
          eq(householdBilling.paymentMethod, "btcpay"),
          or(
            eq(householdBilling.subscriptionStatus, "active"),
            eq(householdBilling.subscriptionStatus, "past_due"),
          ),
          or(
            eq(householdBilling.planId, "saas_pro"),
            eq(householdBilling.planId, "saas_family"),
          ),
          isNotNull(householdBilling.currentPeriodEnd),
          lt(householdBilling.currentPeriodEnd, sql`${now}::timestamptz`),
          notDemoHouseholdSql(sql`${householdBilling.householdId}`),
        ),
      )
      .limit(200),
  );

  result.scanned = candidates.length;

  for (const row of candidates) {
    if (!row.currentPeriodEnd) continue;
    try {
      const clock = btcpayGraceDeadline({
        periodEnd: row.currentPeriodEnd,
        graceDays: grace,
        now,
      });

      if (
        row.subscriptionStatus === "active" &&
        clock.isPastDue &&
        !clock.isExpired
      ) {
        const wrote = await withServiceDb(async (db) => {
          await db
            .update(householdBilling)
            .set({
              subscriptionStatus: "past_due",
              updatedAt: now,
            })
            .where(eq(householdBilling.householdId, row.householdId));
          return true;
        });
        if (wrote) {
          logBillingSubscriptionTransition({
            householdId: row.householdId,
            priorPlanId: parsePlanId(row.planId),
            priorStatus: row.subscriptionStatus,
            nextPlanId: parsePlanId(row.planId),
            nextStatus: "past_due",
          });
          await revalidateEntitlementsForHousehold(row.householdId);
          result.markedPastDue += 1;
        }
        continue;
      }

      if (clock.isExpired) {
        const wrote = await withServiceDb(async (db) => {
          await db
            .update(householdBilling)
            .set({
              planId: "saas_free",
              billingMode: "none",
              subscriptionStatus: "canceled",
              stripeSubscriptionId: null,
              updatedAt: now,
            })
            .where(eq(householdBilling.householdId, row.householdId));
          return true;
        });
        if (wrote) {
          logBillingSubscriptionTransition({
            householdId: row.householdId,
            priorPlanId: parsePlanId(row.planId),
            priorStatus: row.subscriptionStatus,
            nextPlanId: "saas_free",
            nextStatus: "canceled",
          });
          await revalidateEntitlementsForHousehold(row.householdId);
          result.expiredToFree += 1;
        }
      }
    } catch (error) {
      result.errors += 1;
      logger.error("btcpay.expire.failed", {
        householdId: row.householdId,
        error: error instanceof Error ? error.message : "unknown",
      });
    }
  }

  return result;
}
