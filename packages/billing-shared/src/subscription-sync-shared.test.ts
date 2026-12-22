import { describe, expect, it } from "vitest";

import {
  effectiveSaasPlanIdForEntitlements,
  isActiveSubscriptionStatus,
  isForeignSubscriptionDowngrade,
  isPaymentFailedSubscriptionStatus,
  isRetryableSubscriptionSyncSkip,
  isSaasBillingPlanId,
  isSaasSubscriptionPlan,
  isSovereignBillingPlanId,
  mergeSaasPriceIdMap,
  planIdFromStripePriceId,
  resolveHouseholdBillingLookup,
  resolveSaasPlanFromStripeSubscription,
  shouldApplyStripePatchToCompedHousehold,
} from "./subscription-sync-shared";

describe("plan id classifiers", () => {
  it("splits sovereign vs saas plan ids", () => {
    expect(isSovereignBillingPlanId("sovereign_full")).toBe(true);
    expect(isSovereignBillingPlanId("saas_pro")).toBe(false);
    expect(isSaasBillingPlanId("saas_family")).toBe(true);
    expect(isSaasBillingPlanId("sovereign_full")).toBe(false);
    expect(isSaasSubscriptionPlan("saas_pro")).toBe(true);
    expect(isSaasSubscriptionPlan("saas_free")).toBe(false);
  });
});

describe("planIdFromStripePriceId / mergeSaasPriceIdMap", () => {
  it("maps primary and extra price ids", () => {
    const prices = mergeSaasPriceIdMap(
      { pro: "price_pro", family: "price_fam" },
      [
        { priceId: "price_gtm_pro", planId: "saas_pro" },
        { priceId: "price_pro", planId: "saas_pro" }, // dedupe primary
        { priceId: "  ", planId: "saas_family" },
      ],
    );
    expect(planIdFromStripePriceId("price_pro", prices)).toBe("saas_pro");
    expect(planIdFromStripePriceId("price_fam", prices)).toBe("saas_family");
    expect(planIdFromStripePriceId("price_gtm_pro", prices)).toBe("saas_pro");
    expect(planIdFromStripePriceId("price_unknown", prices)).toBeNull();
  });
});

describe("isActiveSubscriptionStatus", () => {
  it("grants entitlements for active/trialing/past_due only", () => {
    expect(isActiveSubscriptionStatus("active")).toBe(true);
    expect(isActiveSubscriptionStatus("trialing")).toBe(true);
    expect(isActiveSubscriptionStatus("past_due")).toBe(true);
    expect(isActiveSubscriptionStatus("canceled")).toBe(false);
    expect(isActiveSubscriptionStatus(null)).toBe(false);
  });
});

describe("resolveHouseholdBillingLookup", () => {
  const subRow = { householdId: "h1", planId: "saas_pro" };
  const sameHouseholdCustomer = {
    householdId: "h1",
    planId: "saas_pro",
  };
  const otherHouseholdCustomer = {
    householdId: "h2",
    planId: "saas_family",
  };

  it("prefers subscription match when customer agrees or is absent", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_1",
        customerId: "cus_1",
        subscriptionMatch: subRow,
        customerMatch: sameHouseholdCustomer,
      }),
    ).toEqual({ row: subRow, conflict: false });

    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_1",
        customerId: null,
        subscriptionMatch: subRow,
        customerMatch: null,
      }),
    ).toEqual({ row: subRow, conflict: false });
  });

  it("flags subscription/customer household conflicts", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_1",
        customerId: "cus_1",
        subscriptionMatch: subRow,
        customerMatch: otherHouseholdCustomer,
      }),
    ).toEqual({ row: null, conflict: true });
  });

  it("falls back to customer when subscription id is absent", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: null,
        customerId: "cus_1",
        subscriptionMatch: null,
        customerMatch: otherHouseholdCustomer,
      }),
    ).toEqual({ row: otherHouseholdCustomer, conflict: false });
  });

  it("falls back to customer when subscription id is not stored yet", () => {
    expect(
      resolveHouseholdBillingLookup({
        subscriptionId: "sub_new",
        customerId: "cus_1",
        subscriptionMatch: null,
        customerMatch: sameHouseholdCustomer,
      }),
    ).toEqual({ row: sameHouseholdCustomer, conflict: false });
  });
});

describe("isRetryableSubscriptionSyncSkip", () => {
  it("retries missing linkage only", () => {
    expect(isRetryableSubscriptionSyncSkip("household_not_found")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip("missing_subscription")).toBe(true);
    expect(isRetryableSubscriptionSyncSkip("lookup_conflict")).toBe(true);
    expect(isRetryableSubscriptionSyncSkip("comped_protected")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip("demo_tenant")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip("sandbox_household")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip("wrong_mode")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip(undefined)).toBe(false);
  });

  it("retries household_not_found only when checkout can race the row commit", () => {
    expect(
      isRetryableSubscriptionSyncSkip(
        "household_not_found",
        "checkout.session.completed",
      ),
    ).toBe(true);
    expect(
      isRetryableSubscriptionSyncSkip(
        "household_not_found",
        "customer.subscription.deleted",
      ),
    ).toBe(false);
    expect(
      isRetryableSubscriptionSyncSkip(
        "household_not_found",
        "customer.subscription.updated",
      ),
    ).toBe(false);
    expect(
      isRetryableSubscriptionSyncSkip("household_not_found", "invoice.paid"),
    ).toBe(false);
    expect(
      isRetryableSubscriptionSyncSkip(
        "household_not_found",
        "invoice.payment_failed",
      ),
    ).toBe(false);
  });
});

describe("comped + stripe patch policy", () => {
  it("ignores non-paid patches while comped", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "comped",
        patchPlanId: "saas_free",
      }),
    ).toBe(false);
  });

  it("applies paid activation onto comped", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "comped",
        patchPlanId: "saas_pro",
        patchSubscriptionStatus: "active",
      }),
    ).toBe(true);
  });

  it("protects product signup trial the same way as comped", () => {
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "trial",
        patchPlanId: "saas_free",
      }),
    ).toBe(false);
    expect(
      shouldApplyStripePatchToCompedHousehold({
        billingMode: "trial",
        patchPlanId: "saas_pro",
        patchSubscriptionStatus: "active",
      }),
    ).toBe(true);
  });
});

describe("resolveSaasPlanFromStripeSubscription", () => {
  const prices = { pro: "price_pro", family: "price_fam" };

  it("returns free when status is not entitling", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "canceled",
        priceId: "price_pro",
        prices,
      }),
    ).toBe("saas_free");
  });

  it("prefers price map then metadata target plan", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "active",
        priceId: "price_fam",
        prices,
      }),
    ).toBe("saas_family");
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "trialing",
        priceId: "price_unknown",
        metadataTargetPlan: "saas_pro",
        prices,
      }),
    ).toBe("saas_pro");
  });

  it("keeps previous paid plan when price reverse-map misses", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "active",
        priceId: "price_rotated_unknown",
        prices,
        previousPlanId: "saas_family",
      }),
    ).toBe("saas_family");
  });
});

describe("effectiveSaasPlanIdForEntitlements", () => {
  it("forces free on terminal status unless comped", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_free");
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        billingMode: "comped",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_pro");
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        billingMode: "trial",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_pro");
  });

  it("forces free on incomplete payment status", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        subscriptionStatus: "incomplete",
      }),
    ).toBe("saas_free");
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

  it("returns null for non-saas plan ids", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({ planId: "sovereign_full" }),
    ).toBeNull();
  });
});

describe("canceled subscription plan state (period end does not extend access)", () => {
  it("resolves canceled to Free whatever the price or metadata says", () => {
    expect(
      resolveSaasPlanFromStripeSubscription({
        status: "canceled",
        priceId: "price_pro",
        metadataTargetPlan: "saas_pro",
        prices: { pro: "price_pro", family: "price_fam" },
        previousPlanId: "saas_pro",
      }),
    ).toBe("saas_free");
  });

  it("reads a stale paid plan_id with status canceled as Free, not paid until period end", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_pro",
        billingMode: "subscription",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_free");
  });

  it("keeps a running comp or signup trial entitled even next to a canceled status", () => {
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_family",
        billingMode: "comped",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_family");
    expect(
      effectiveSaasPlanIdForEntitlements({
        planId: "saas_free",
        billingMode: "trial",
        subscriptionStatus: "canceled",
      }),
    ).toBe("saas_pro");
  });
});

describe("isForeignSubscriptionDowngrade", () => {
  const base = {
    storedSubscriptionId: "sub_live",
    storedSubscriptionStatus: "active",
    patchSubscriptionId: "sub_orphan",
    patchSubscriptionStatus: "canceled",
  };

  it("ignores non-entitling updates from another subscription", () => {
    expect(isForeignSubscriptionDowngrade(base)).toBe(true);
    expect(
      isForeignSubscriptionDowngrade({
        ...base,
        patchSubscriptionStatus: "past_due",
      }),
    ).toBe(true);
  });

  it("accepts a healthy replacement subscription", () => {
    expect(
      isForeignSubscriptionDowngrade({
        ...base,
        patchSubscriptionStatus: "active",
      }),
    ).toBe(false);
  });

  it("accepts updates for the stored subscription or when nothing entitles", () => {
    expect(
      isForeignSubscriptionDowngrade({
        ...base,
        patchSubscriptionId: "sub_live",
      }),
    ).toBe(false);
    expect(
      isForeignSubscriptionDowngrade({
        ...base,
        storedSubscriptionStatus: "canceled",
      }),
    ).toBe(false);
    expect(
      isForeignSubscriptionDowngrade({ ...base, storedSubscriptionId: null }),
    ).toBe(false);
  });
});

describe("isPaymentFailedSubscriptionStatus", () => {
  it("only matches live dunning statuses", () => {
    expect(isPaymentFailedSubscriptionStatus("past_due")).toBe(true);
    expect(isPaymentFailedSubscriptionStatus("unpaid")).toBe(true);
    expect(isPaymentFailedSubscriptionStatus("active")).toBe(false);
    expect(isPaymentFailedSubscriptionStatus("canceled")).toBe(false);
  });
});

describe("isRetryableSubscriptionSyncSkip (ordering guards)", () => {
  it("acks stale and foreign-subscription skips", () => {
    expect(isRetryableSubscriptionSyncSkip("stale_event")).toBe(false);
    expect(isRetryableSubscriptionSyncSkip("foreign_subscription")).toBe(false);
  });
});
