import "server-only";

import { asc, eq, ilike, or } from "drizzle-orm";
import {
  COMPED_SUBSCRIPTION_STATUS,
  type CompedGrantablePlan,
  type CompedHouseholdAdminRow,
  isCompedBillingMode,
  isCompedPlanActive,
} from "@/lib/billing/comped-plan-shared";
import { getStripeSecretKey } from "@/lib/billing/config";
import { resolveStripeAccountMode } from "@/lib/billing/stripe-mode";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { households } from "@/lib/db/schema";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { parsePlanId } from "@/lib/entitlements/household";
import {
  buildStripeCustomerDashboardUrl,
  buildStripeSubscriptionDashboardUrl,
  isStripeTestModeFromSecretKey,
  resolvePrimaryStripeDashboardUrl,
} from "@/lib/ops/stripe-links-shared";

export class CompedPlanError extends Error {
  constructor(public code: string) {
    super(code);
    this.name = "CompedPlanError";
  }
}

function stripeTestMode(): boolean {
  return isStripeTestModeFromSecretKey(getStripeSecretKey());
}

function stripeUrlsForBilling(input: {
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
}) {
  const testMode = stripeTestMode();
  const stripePrimary = resolvePrimaryStripeDashboardUrl({
    stripeCustomerId: input.stripeCustomerId,
    stripeSubscriptionId: input.stripeSubscriptionId,
    testMode,
  });
  return {
    stripeCustomerUrl: input.stripeCustomerId
      ? buildStripeCustomerDashboardUrl(input.stripeCustomerId, testMode)
      : null,
    stripeSubscriptionUrl: input.stripeSubscriptionId
      ? buildStripeSubscriptionDashboardUrl(
          input.stripeSubscriptionId,
          testMode,
        )
      : null,
    stripePrimaryUrl: stripePrimary?.href ?? null,
    stripePrimaryLabel: stripePrimary?.label ?? null,
  };
}

function mapAdminRow(row: {
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string;
  planId: string;
  billingMode: string;
  subscriptionStatus: string | null;
  stripeCustomerId: string | null;
  stripeSubscriptionId: string | null;
  compedUntil: Date | null;
  compedNote: string | null;
}): CompedHouseholdAdminRow {
  return {
    householdId: row.householdId,
    householdName: row.householdName,
    ownerUserId: row.ownerUserId,
    ownerEmail: row.ownerEmail,
    planId: parsePlanId(row.planId),
    billingMode: row.billingMode,
    subscriptionStatus: row.subscriptionStatus,
    stripeCustomerId: row.stripeCustomerId,
    stripeSubscriptionId: row.stripeSubscriptionId,
    ...stripeUrlsForBilling({
      stripeCustomerId: row.stripeCustomerId,
      stripeSubscriptionId: row.stripeSubscriptionId,
    }),
    compedUntil: row.compedUntil?.toISOString() ?? null,
    compedNote: row.compedNote,
  };
}

export async function grantCompedPlan(input: {
  householdId: string;
  planId: CompedGrantablePlan;
  until?: Date | null;
  note?: string | null;
}): Promise<void> {
  await resolveStripeAccountMode();
  const now = new Date();

  await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        planId: householdBilling.planId,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, input.householdId))
      .limit(1);

    if (!existing) {
      throw new CompedPlanError("HOUSEHOLD_NOT_FOUND");
    }

    if (
      existing.planId === "sovereign_full" ||
      existing.planId === "sovereign_supporter"
    ) {
      throw new CompedPlanError("SOVEREIGN_HOUSEHOLD");
    }

    await db
      .update(householdBilling)
      .set({
        planId: input.planId,
        billingMode: "comped",
        subscriptionStatus: COMPED_SUBSCRIPTION_STATUS,
        compedUntil: input.until ?? null,
        compedNote: input.note?.trim() || null,
        updatedAt: now,
      })
      .where(eq(householdBilling.householdId, input.householdId));
  });
}

export async function revokeCompedPlan(householdId: string): Promise<void> {
  await resolveStripeAccountMode();
  const now = new Date();

  await withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        billingMode: householdBilling.billingMode,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);

    if (!existing) {
      throw new CompedPlanError("HOUSEHOLD_NOT_FOUND");
    }

    if (!isCompedBillingMode(existing.billingMode)) {
      throw new CompedPlanError("NOT_COMPED");
    }

    await db
      .update(householdBilling)
      .set({
        planId: "saas_free",
        billingMode: "none",
        subscriptionStatus: null,
        compedUntil: null,
        compedNote: null,
        updatedAt: now,
      })
      .where(eq(householdBilling.householdId, householdId));
  });
}

export async function expireCompedPlanIfNeeded(householdId: string): Promise<{
  expired: boolean;
  planId?: PlanId;
}> {
  const now = new Date();

  return withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        billingMode: householdBilling.billingMode,
        compedUntil: householdBilling.compedUntil,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);

    if (!existing || !isCompedBillingMode(existing.billingMode)) {
      return { expired: false };
    }

    if (
      isCompedPlanActive({
        billingMode: existing.billingMode,
        compedUntil: existing.compedUntil,
        now,
      })
    ) {
      return { expired: false };
    }

    await db
      .update(householdBilling)
      .set({
        planId: "saas_free",
        billingMode: "none",
        subscriptionStatus: null,
        compedUntil: null,
        compedNote: null,
        updatedAt: now,
      })
      .where(eq(householdBilling.householdId, householdId));

    return { expired: true, planId: "saas_free" };
  });
}

const COMPED_HOUSEHOLD_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function searchCompedHouseholds(
  query?: string,
): Promise<CompedHouseholdAdminRow[]> {
  await resolveStripeAccountMode();
  const q = query?.trim();

  return withServiceDb(async (db) => {
    const base = db
      .select({
        householdId: households.id,
        householdName: households.name,
        ownerUserId: households.ownerId,
        ownerEmail: users.email,
        planId: householdBilling.planId,
        billingMode: householdBilling.billingMode,
        subscriptionStatus: householdBilling.subscriptionStatus,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        compedUntil: householdBilling.compedUntil,
        compedNote: householdBilling.compedNote,
      })
      .from(householdBilling)
      .innerJoin(households, eq(householdBilling.householdId, households.id))
      .innerJoin(users, eq(households.ownerId, users.id));

    if (q) {
      const pattern = `%${q.replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
      const conditions = [
        ilike(users.email, pattern),
        ilike(households.name, pattern),
      ];
      if (COMPED_HOUSEHOLD_UUID_RE.test(q)) {
        conditions.push(eq(households.id, q));
      }
      const rows = await base.where(or(...conditions)).limit(50);
      return rows.map(mapAdminRow);
    }

    const rows = await base
      .where(eq(householdBilling.billingMode, "comped"))
      .orderBy(asc(householdBilling.compedUntil))
      .limit(100);

    return rows.map(mapAdminRow);
  });
}
