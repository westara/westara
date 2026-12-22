import { describe, expect, it } from "vitest";

import {
  type BillingCampaignRow,
  type BillingOfferRow,
  GTM_CAMPAIGN_SURFACES,
  GTM_PAID_PLAN_IDS,
  isCampaignActiveForSurface,
  isGtmPaidPlanId,
  pickCheckoutPriceId,
} from "./gtm-shared";

function offer(
  partial: Partial<BillingOfferRow> & Pick<BillingOfferRow, "id">,
): BillingOfferRow {
  return {
    slug: partial.slug ?? "solo-monthly",
    name: partial.name ?? "Solo",
    planId: partial.planId ?? "saas_pro",
    interval: partial.interval ?? "month",
    stripePriceIdMonthly: partial.stripePriceIdMonthly ?? "price_m",
    stripePriceIdYearly: partial.stripePriceIdYearly ?? "price_y",
    displayPriceEn: null,
    displayPriceDe: null,
    benefitLineEn: null,
    benefitLineDe: null,
    ctaLabelEn: null,
    ctaLabelDe: null,
    badge: null,
    trialDaysOverride: null,
    visibility: "public",
    status: "live",
    sortOrder: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    publishedAt: "2026-01-01T00:00:00.000Z",
    publishedBy: null,
    ...partial,
  };
}

function campaign(
  partial: Partial<BillingCampaignRow> & Pick<BillingCampaignRow, "id">,
): BillingCampaignRow {
  return {
    slug: partial.slug ?? "launch",
    name: partial.name ?? "Launch",
    hypothesis: null,
    startsAt: null,
    endsAt: null,
    offerIds: partial.offerIds ?? ["o1"],
    surfaces: partial.surfaces ?? ["plans"],
    audience: partial.audience ?? "all",
    utmCampaign: null,
    promoCode: null,
    stripeCouponId: null,
    successMetric: null,
    status: partial.status ?? "live",
    effectiveStatus: partial.effectiveStatus ?? partial.status ?? "live",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    publishedAt: null,
    publishedBy: null,
    ...partial,
  };
}

describe("GTM catalog constants", () => {
  it("lists paid plans and campaign surfaces", () => {
    expect(GTM_PAID_PLAN_IDS).toEqual(["saas_pro", "saas_family"]);
    expect(GTM_CAMPAIGN_SURFACES).toContain("plan_upgrade_rescue");
    expect(GTM_CAMPAIGN_SURFACES).toContain("bridge_household_teaser");
    expect(isGtmPaidPlanId("saas_pro")).toBe(true);
    expect(isGtmPaidPlanId("saas_free")).toBe(false);
  });
});

describe("pickCheckoutPriceId", () => {
  it("picks monthly or yearly stripe price ids", () => {
    const row = offer({ id: "o1" });
    expect(pickCheckoutPriceId(row, "month")).toBe("price_m");
    expect(pickCheckoutPriceId(row, "year")).toBe("price_y");
  });

  it("refuses the monthly price when a yearly choice has no yearly price id", () => {
    const monthlyOnly = offer({
      id: "o2",
      stripePriceIdYearly: null,
    });
    expect(pickCheckoutPriceId(monthlyOnly, "year")).toBeNull();
    expect(pickCheckoutPriceId(monthlyOnly, "month")).toBe("price_m");
  });
});

describe("isCampaignActiveForSurface", () => {
  it("requires effectiveStatus live and matching surface", () => {
    const live = campaign({
      id: "c1",
      effectiveStatus: "live",
      surfaces: ["plans"],
    });
    expect(isCampaignActiveForSurface(live, "plans")).toBe(true);
    expect(isCampaignActiveForSurface(live, "usage_tab")).toBe(false);
  });

  it("rejects non-live effective status", () => {
    const draft = campaign({
      id: "c2",
      status: "draft",
      effectiveStatus: "draft",
      surfaces: ["plans"],
    });
    expect(isCampaignActiveForSurface(draft, "plans")).toBe(false);
  });
});
