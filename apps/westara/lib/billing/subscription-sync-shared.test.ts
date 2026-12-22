import { describe, expect, it } from "vitest";

import {
  effectiveSaasPlanIdForEntitlements,
  isActiveSubscriptionStatus,
  isSaasBillingPlanId,
  isSovereignBillingPlanId,
  mergeSaasPriceIdMap,
  planIdFromStripePriceId,
  resolveHouseholdBillingLookup,
  resolveSaasPlanFromStripeSubscription,
  shouldApplyStripePatchToCompedHousehold,
} from "@/lib/billing/subscription-sync-shared";

const prices = { pro: "price_pro", family: "price_family" };

describe("planIdFromStripePriceId", () => {
  it("maps configured Stripe price IDs", () => {
    expect(planIdFromStripePriceId("price_pro", prices)).toBe("saas_pro");
    expect(planIdFromStripePriceId("price_family", prices)).toBe("saas_family");
    expect(planIdFromStripePriceId("price_unknown", prices)).toBeNull();
  });

  it("maps extra GTM offer price IDs after env defaults", () => {
    const withExtras = mergeSaasPriceIdMap(prices, [
      { priceId: "price_family_annual", planId: "saas_family" },
      { priceId: "price_pro", planId: "saas_pro" }, // duplicate env — ignored
    ]);
    expect(planIdFromStripePriceId("price_family_annual", withExtras)).toBe(
      "saas_family",
    );
    expect(planIdFromStripePriceId("price_pro", withExtras)).toBe("saas_pro");
    expect(withExtras.extras).toEqual([
      { priceId: "price_family_annual", planId: "saas_family" },
    ]);
  });
});

describe("isSovereignBillingPlanId", () => {
  it("rejects SaaS plans", () => {
    expect(isSovereignBillingPlanId("sovereign_full")).toBe(true);
    expect(isSovereignBillingPlanId("saas_pro")).toBe(false);
  });
});

describe("isSaasBillingPlanId", () => {
  it("rejects sovereign plans", () => {
    expect(isSaasBillingPlanId("saas_free")).toBe(true);
    expect(isSaasBillingPlanId("sovereign_supporter")).toBe(false);
  });
});

describe("isActiveSubscriptionStatus", () => {
  it("allow-lists entitling statuses only", () => {
    expect(isActiveSubscriptionStatus("active")).toBe(true);
    expect(isActiveSubscriptionStatus("trialing")).toBe(true);
    expect(isActiveSubscriptionStatus("past_due")).toBe(true);
    expect(isActiveSubscriptionStatus("incomplete")).toBe(false);
    expect(isActiveSubscriptionStatus("canceled")).toBe(false);
    expect(isActiveSubscriptionStatus("unpaid")).toBe(false);
  });
});

describe("resolveHouseholdBillingLookup", () => {
  const subRow = { householdId: "hh-sub", planId: "saas_pro" };
  const custRow = { householdId: "hh-cust", planId: "saas_free" };

  it("prefers subscription ID match when customer agrees", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_1",
        customerId: "cus_1",
        subscriptionMatch: subRow,
        customerMatch: subRow,
      }),
    ).toEqual({ row: subRow, conflict: false });
  });

  it("rejects conflicting subscription and customer matches", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_1",
        customerId: "cus_1",
        subscriptionMatch: subRow,
        customerMatch: { householdId: "hh-other", planId: "saas_family" },
      }),
    ).toEqual({ row: null, conflict: true });
  });

  it("falls back to customer when subscription ID is absent", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: null,
        customerId: "cus_1",
        subscriptionMatch: null,
        customerMatch: custRow,
      }),
    ).toEqual({ row: custRow, conflict: false });
  });

  it("falls back to customer when subscription ID is present but not stored yet", () => {
    // First webhook race: sub id not written to household_billing yet.
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_new",
        customerId: "cus_1",
        subscriptionMatch: null,
        customerMatch: custRow,
      }),
    ).toEqual({ row: custRow, conflict: false });
  });
});

describe("shouldApplyStripePatchToCompedHousehold", () => {
  it("allows all patches for non-comped households", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "subscription",
        patchPlanId: "saas_free",
        patchSubscriptionStatus: "canceled",
      }),
    ).toBe(true);
  });

  it("blocks Stripe downgrades on comped households", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "comped",
        patchPlanId: "saas_free",
        patchSubscriptionStatus: "canceled",
      }),
    ).toBe(false);
  });

  it("blocks inactive paid patches on comped households", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "comped",
        patchPlanId: "saas_pro",
        patchSubscriptionStatus: "incomplete",
      }),
    ).toBe(false);
  });

  it("allows activating a paid subscription on comped households", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "comped",
        patchPlanId: "saas_family",
        patchSubscriptionStatus: "active",
      }),
    ).toBe(true);
  });
});

describe("effectiveSaasPlanIdForEntitlements", () => {
  it("downgrades terminal subscription status to free", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_free");
  });

  it("keeps paid plan for past_due and active", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_family",
        billingMode: "subscription",
        subscriptionStatus: "past_due",
      }),
    ).toBe("saas_family");
  });

  it("does not override comped plans", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        billingMode: "comped",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_pro");
  });

  it("grants Solo while the product signup trial is live even if plan_id drifted", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_free",
        billingMode: "trial",
        subscriptionStatus: "trial",
      }),
    ).toBe("saas_pro");
  });
});

describe("resolveSaasPlanFromStripeSubscription", () => {
  it("maps active subscriptions from price ID", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "active",
        priceId: "price_family",
        prices,
      }),
    ).toBe("saas_family");
  });

  it("reverts canceled subscriptions to free", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "canceled",
        priceId: "price_pro",
        prices,
      }),
    ).toBe("saas_free");
  });

  it("falls back to metadata target plan", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "active",
        priceId: null,
        metadataTargetPlan: "saas_pro",
        prices,
      }),
    ).toBe("saas_pro");
  });

  it("does not entitle incomplete subscriptions", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "incomplete",
        priceId: "price_pro",
        prices,
      }),
    ).toBe("saas_free");
  });
});
