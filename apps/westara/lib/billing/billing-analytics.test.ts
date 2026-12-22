import { describe, expect, it, vi } from "vitest";

import {
  logBillingSubscriptionTransition,
  normalizeBillingCheckoutSource,
} from "@/lib/billing/billing-analytics";

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn() },
}));

import { logger } from "@/lib/logger";

describe("normalizeBillingCheckoutSource", () => {
  it("maps known funnel sources", () => {
    expect(normalizeBillingCheckoutSource("partner_nudge")).toBe(
      "partner_nudge",
    );
    expect(normalizeBillingCheckoutSource("usage_tab")).toBe("usage_tab");
    expect(normalizeBillingCheckoutSource("quota_symbols")).toBe(
      "quota_symbols",
    );
    expect(normalizeBillingCheckoutSource("grok_hub")).toBe("grok_hub");
    expect(normalizeBillingCheckoutSource("bridge_household_teaser")).toBe(
      "bridge_household_teaser",
    );
    expect(normalizeBillingCheckoutSource(null)).toBe("unknown");
  });
});

describe("logBillingSubscriptionTransition", () => {
  it("emits trial_started when status becomes trialing", () => {
    vi.mocked(logger.info).mockClear();
    logBillingSubscriptionTransition({
      householdId: "hh-1",
      priorPlanId: "saas_free",
      priorStatus: null,
      nextPlanId: "saas_family",
      nextStatus: "trialing",
      upgradeSource: "partner_nudge",
    });
    expect(logger.info).toHaveBeenCalledWith(
      "billing.trial_started",
      expect.objectContaining({
        householdId: "hh-1",
        planId: "saas_family",
        source: "partner_nudge",
      }),
    );
  });

  it("does not emit trial_started when status is unchanged", () => {
    vi.mocked(logger.info).mockClear();
    logBillingSubscriptionTransition({
      householdId: "hh-1",
      priorPlanId: "saas_family",
      priorStatus: "trialing",
      nextPlanId: "saas_family",
      nextStatus: "trialing",
    });
    expect(logger.info).not.toHaveBeenCalledWith(
      "billing.trial_started",
      expect.anything(),
    );
  });

  it("emits trial_converted and upgraded_to_family on activation", () => {
    vi.mocked(logger.info).mockClear();
    logBillingSubscriptionTransition({
      householdId: "hh-1",
      priorPlanId: "saas_pro",
      priorStatus: "trialing",
      nextPlanId: "saas_family",
      nextStatus: "active",
    });
    expect(logger.info).toHaveBeenCalledWith(
      "billing.trial_converted",
      expect.objectContaining({ householdId: "hh-1" }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      "billing.upgraded_to_family",
      expect.objectContaining({ householdId: "hh-1" }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      "billing.plan_changed",
      expect.objectContaining({
        planId: "saas_family",
        priorPlanId: "saas_pro",
      }),
    );
  });

  it("emits downgraded_to_pro when family moves to solo", () => {
    vi.mocked(logger.info).mockClear();
    logBillingSubscriptionTransition({
      householdId: "hh-1",
      priorPlanId: "saas_family",
      priorStatus: "active",
      nextPlanId: "saas_pro",
      nextStatus: "active",
      upgradeSource: "usage_tab",
    });
    expect(logger.info).toHaveBeenCalledWith(
      "billing.downgraded_to_pro",
      expect.objectContaining({
        householdId: "hh-1",
        planId: "saas_pro",
        priorPlanId: "saas_family",
        source: "usage_tab",
      }),
    );
    expect(logger.info).toHaveBeenCalledWith(
      "billing.plan_changed",
      expect.objectContaining({ planId: "saas_pro" }),
    );
  });
});
