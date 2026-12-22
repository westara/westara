import "server-only";

import { eq } from "drizzle-orm";

import type { DonationKind } from "@/lib/billing/billing-shared";
import { stripeIdMode } from "@/lib/billing/stripe-client";
import {
  stripeCustomerIdField,
  stripeIdForMode,
  stripeSubscriptionIdField,
} from "@/lib/billing/stripe-mode-ids";
import { sandboxBillingMayApply } from "@/lib/billing/subscription-sync";
import { withServiceDb } from "@/lib/db";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { getDeploymentMode } from "@/lib/deployment/mode";

export type SupporterBillingPatch = {
  householdId: string;
  kind: DonationKind;
  stripeCustomerId?: string | null;
  stripeSubscriptionId?: string | null;
  subscriptionStatus?: string | null;
};

const SOVEREIGN_PLAN_IDS = new Set(["sovereign_full", "sovereign_supporter"]);

/**
 * Idempotently mark a sovereign household as a supporter.
 * Never modifies SaaS billing rows or downgrades plan tiers.
 */
export async function applySupporterBillingPatch(
  patch: SupporterBillingPatch,
): Promise<boolean> {
  if (getDeploymentMode() !== "sovereign") {
    return false;
  }

  const supporterTier = patch.kind === "recurring" ? "recurring" : "one_time";
  const now = new Date();

  if (!(await sandboxBillingMayApply(patch.householdId))) {
    return false;
  }

  const mode = stripeIdMode();
  return withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        planId: householdBilling.planId,
        supporterTier: householdBilling.supporterTier,
        supporterSince: householdBilling.supporterSince,
        stripeCustomerId: householdBilling.stripeCustomerId,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeCustomerIdSandbox: householdBilling.stripeCustomerIdSandbox,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, patch.householdId))
      .limit(1);

    if (!existing) return false;
    if (!SOVEREIGN_PLAN_IDS.has(existing.planId)) {
      return false;
    }

    const nextTier =
      existing.supporterTier === "recurring"
        ? "recurring"
        : supporterTier === "recurring"
          ? "recurring"
          : supporterTier;

    await db
      .update(householdBilling)
      .set({
        planId: "sovereign_supporter",
        billingMode: "donation",
        supporterTier: nextTier,
        supporterSince: existing.supporterSince ?? now,
        [stripeCustomerIdField(mode)]:
          patch.stripeCustomerId ??
          stripeIdForMode(existing, mode, "customer") ??
          null,
        [stripeSubscriptionIdField(mode)]:
          patch.kind === "recurring"
            ? (patch.stripeSubscriptionId ??
              stripeIdForMode(existing, mode, "subscription") ??
              null)
            : stripeIdForMode(existing, mode, "subscription"),
        subscriptionStatus:
          patch.subscriptionStatus ??
          (patch.kind === "recurring"
            ? "active"
            : stripeIdForMode(existing, mode, "subscription")
              ? "active"
              : null),
        updatedAt: now,
      })
      .where(eq(householdBilling.householdId, patch.householdId));

    return true;
  });
}

export async function clearRecurringSupporterStatus(
  householdId: string,
  input?: { subscriptionId?: string | null },
): Promise<boolean> {
  if (getDeploymentMode() !== "sovereign") return false;
  if (!(await sandboxBillingMayApply(householdId))) return false;

  const mode = stripeIdMode();
  return withServiceDb(async (db) => {
    const [existing] = await db
      .select({
        planId: householdBilling.planId,
        supporterTier: householdBilling.supporterTier,
        stripeSubscriptionId: householdBilling.stripeSubscriptionId,
        stripeSubscriptionIdSandbox:
          householdBilling.stripeSubscriptionIdSandbox,
      })
      .from(householdBilling)
      .where(eq(householdBilling.householdId, householdId))
      .limit(1);

    if (!existing || !SOVEREIGN_PLAN_IDS.has(existing.planId)) {
      return false;
    }

    if (existing.supporterTier !== "recurring") {
      return false;
    }

    const storedId = stripeIdForMode(existing, mode, "subscription");
    const eventId = input?.subscriptionId?.trim() || null;
    if (eventId && eventId !== storedId) return false;

    const otherId =
      mode === "sandbox"
        ? existing.stripeSubscriptionId?.trim() || null
        : existing.stripeSubscriptionIdSandbox?.trim() || null;
    const revokeShared = mode === "live" || !otherId;

    await db
      .update(householdBilling)
      .set({
        [stripeSubscriptionIdField(mode)]: null,
        ...(revokeShared
          ? {
              supporterTier: "none" as const,
              subscriptionStatus: "canceled",
              planId: "sovereign_full",
              billingMode: "none" as const,
            }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(householdBilling.householdId, householdId));

    return true;
  });
}
