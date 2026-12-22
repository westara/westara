import { describe, expect, it } from "vitest";

import {
  HOUSEHOLD_PARTNER_UPGRADE_HREF,
  resolvePartnerNudgeUpgradeHref,
} from "@/lib/captain/bridge/household-partner-nudge-shared";

describe("household-partner-nudge-shared", () => {
  it("deep-links upgrade CTA to Family plan", () => {
    expect(resolvePartnerNudgeUpgradeHref()).toBe(
      HOUSEHOLD_PARTNER_UPGRADE_HREF,
    );
    expect(resolvePartnerNudgeUpgradeHref()).toContain("plan=family");
    expect(resolvePartnerNudgeUpgradeHref()).toContain("source=partner_nudge");
  });

  it("prefers live GTM campaign upgrade href when provided", () => {
    const href = resolvePartnerNudgeUpgradeHref({
      surface: "partner_nudge",
      campaignId: "c1",
      campaignSlug: "partner_q3",
      utmCampaign: "partner_q3",
      promoCode: null,
      stripeCouponId: null,
      offerId: "o1",
      offerSlug: "family_default",
      planId: "saas_family",
      displayPriceEn: "€17.99/mo",
      displayPriceDe: null,
      benefitLineEn: null,
      benefitLineDe: null,
      ctaLabelEn: null,
      ctaLabelDe: null,
      badge: "recommended",
      trialDaysOverride: null,
      stripePriceIdMonthly: "price_x",
      stripePriceIdYearly: null,
      upgradeHref:
        "/settings/billing?plan=family&source=partner_nudge&offer=family_default&utm_campaign=partner_q3",
      checkoutSource: "partner_nudge",
    });
    expect(href).toContain("offer=family_default");
    expect(href).toContain("utm_campaign=partner_q3");
  });
});
