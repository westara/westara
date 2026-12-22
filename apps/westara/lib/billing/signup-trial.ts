import "server-only";

import { and, eq, lt, sql } from "drizzle-orm";
import { logBillingAnalytics } from "@/lib/billing/billing-analytics";
import { getSaasTrialDays } from "@/lib/billing/config";
import {
  buildSaasHouseholdBillingInsert,
  isSignupTrialActive,
  isSignupTrialBillingMode,
  type SaasHouseholdBillingBootstrap,
  SIGNUP_TRIAL_BILLING_MODE,
  SIGNUP_TRIAL_PLAN_ID,
} from "@/lib/billing/signup-trial-shared";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { notDemoHouseholdSql } from "@/lib/demo/not-demo-tenant-sql";
import { revalidateEntitlementsForHousehold } from "@/lib/entitlements/invalidate-entitlements-cache";
import { logger } from "@/lib/logger";

export function saasHouseholdBillingInsertValues(
  now = new Date(),
): SaasHouseholdBillingBootstrap {
  return buildSaasHouseholdBillingInsert({
    trialDays: getSaasTrialDays(),
    now,
  });
}

export async function expireSignupTrialIfNeeded(householdId: string): Promise<{
  expired: boolean;
  planId?: "saas_free";
}> {
  const now = new Date();

  const result = await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        billingMode: householdBilling.billingMode,
        compedUntil: householdBilling.compedUntil,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);

    if (!existing || !isSignupTrialBillingMode(existing.billingMode)) {
      return { expired: false };
    }

    if (
      isSignupTrialActive({
        billingMode: existing.billingMode,
        until: existing.compedUntil,
        now,
      })
    ) {
      return { expired: false };
    }

    const updated = await db
      .update(householdBilling)
      .set({
        planId: "saas_free",
        billingMode: "none",
        subscriptionStatus: null,
        compedUntil: null,
        compedNote: null,
        updatedAt: now,
      })
      .where(
        and(
          eq(householdBilling.householdId, householdId),
          eq(householdBilling.billingMode, SIGNUP_TRIAL_BILLING_MODE),
        ),
      )
      .returning({ householdId: householdBilling.householdId });

    if (updated.length === 0) {
      return { expired: false };
    }

    logger.info("billing.signup_trial.expired", { householdId });
    logBillingAnalytics("billing.plan_changed", {
      householdId,
      planId: "saas_free",
      priorPlanId: SIGNUP_TRIAL_PLAN_ID,
      subscriptionStatus: null,
    });

    return { expired: true, planId: "saas_free" as const };
  });

  if (result.expired) {
    await revalidateEntitlementsForHousehold(householdId);
  }
  return result;
}

export type SignupTrialExpirePassResult = {
  scanned: number;
  expiredToFree: number;
  errors: number;
};

/**
 * Batch expire product signup trials whose window has elapsed.
 * Complements per-read expire so AIS/AI stop even if the captain is idle.
 * Scan every elapsed `billing_mode = trial` row — do not filter `plan_id`.
 * Drifted Free + live trial still has Solo features until this fires.
 */
export async function runSignupTrialExpirePass(
  now = new Date(),
): Promise<SignupTrialExpirePassResult> {
  const result: SignupTrialExpirePassResult = {
    scanned: 0,
    expiredToFree: 0,
    errors: 0,
  };

  const candidates = await withServiceDb(async (db) =>
    db
      .select({ householdId: householdBilling.householdId })
      .from(householdBilling)
      .where(
        and(
          eq(householdBilling.billingMode, SIGNUP_TRIAL_BILLING_MODE),
          lt(householdBilling.compedUntil, now),
          notDemoHouseholdSql(sql`${householdBilling.householdId}`),
        ),
      )
      .limit(200),
  );

  result.scanned = candidates.length;

  for (const row of candidates) {
    try {
      const expired = await expireSignupTrialIfNeeded(row.householdId);
      if (expired.expired) result.expiredToFree += 1;
    } catch (error) {
      result.errors += 1;
      logger.error("billing.signup_trial.expire_pass_failed", {
        householdId: row.householdId,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return result;
}
