/** Client-safe complimentary (beta) plan helpers. */

import type { PlanId } from "@captain/entitlements-shared/catalog-shared";
import type { SaasSubscriptionPlan } from "./subscriptions-shared";

export const COMPED_SUBSCRIPTION_STATUS = "comped" as const;

export const COMPED_GRANTABLE_PLANS = [
  "saas_pro",
  "saas_family",
] as const satisfies readonly SaasSubscriptionPlan[];

export type CompedGrantablePlan = (typeof COMPED_GRANTABLE_PLANS)[number];

export type CompedHouseholdAdminRow = {
  householdId: string;
  householdName: string;
  ownerUserId: string;
  ownerEmail: string;
  planId: PlanId;
  billingMode: string;
  subscriptionStatus: string | null;
  stripeCustomerId: string | null;
  stripeCustomerUrl: string | null;
  stripeSubscriptionId: string | null;
  stripeSubscriptionUrl: string | null;
  stripePrimaryUrl: string | null;
  stripePrimaryLabel: string | null;
  compedUntil: string | null;
  compedNote: string | null;
};

export function isCompedBillingMode(
  billingMode: string | null | undefined,
): boolean {
  return billingMode === "comped";
}

export function isCompedGrantablePlan(
  planId: string | null | undefined,
): planId is CompedGrantablePlan {
  return planId === "saas_pro" || planId === "saas_family";
}

export function isCompedPlanActive(input: {
  billingMode: string | null | undefined;
  compedUntil?: string | Date | null;
  now?: Date;
}): boolean {
  if (!isCompedBillingMode(input.billingMode)) return false;
  if (!input.compedUntil) return true;
  const until =
    input.compedUntil instanceof Date
      ? input.compedUntil
      : new Date(input.compedUntil);
  if (Number.isNaN(until.getTime())) return true;
  const now = input.now ?? new Date();
  return until.getTime() > now.getTime();
}

export function formatCompedUntilLabel(
  compedUntil: string | null | undefined,
  formatLocale = "en-DE",
): string | null {
  if (!compedUntil) return null;
  const date = new Date(compedUntil);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(formatLocale, { dateStyle: "medium" }).format(
    date,
  );
}
