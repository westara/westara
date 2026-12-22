import { describe, expect, it } from "vitest";

import type {
  BillingCampaignRow,
  BillingOfferRow,
} from "@/lib/billing/gtm-shared";
import {
  resolveCheckoutPromotionFromCatalog,
  resolveLiveOfferForCheckout,
  resolvePromotionForOfferSlug,
} from "@/lib/billing/gtm-surface-shared";

function offer(
  partial: Partial<BillingOfferRow> & Pick<BillingOfferRow, "id" | "planId">,
): BillingOfferRow {
  return {
    id: partial.id,
    slug: partial.slug ?? partial.id,
    name: partial.name ?? "Offer",
    planId: partial.planId,
    interval: partial.interval ?? "both",
    stripePriceIdMonthly: partial.stripePriceIdMonthly ?? "price_mo",
    stripePriceIdYearly: partial.stripePriceIdYearly ?? "price_yr",
    displayPriceEn: partial.displayPriceEn ?? "€12",
    displayPriceDe: partial.displayPriceDe ?? null,
    benefitLineEn: partial.benefitLineEn ?? null,
    benefitLineDe: partial.benefitLineDe ?? null,
    ctaLabelEn: partial.ctaLabelEn ?? null,
    ctaLabelDe: partial.ctaLabelDe ?? null,
    badge: partial.badge ?? null,
    trialDaysOverride: partial.trialDaysOverride ?? 14,
    visibility: partial.visibility ?? "public",
    status: partial.status ?? "live",
    sortOrder: partial.sortOrder ?? 0,
    createdAt: partial.createdAt ?? "2026-07-01T00:00:00.000Z",
    updatedAt: partial.updatedAt ?? "2026-07-01T00:00:00.000Z",
    publishedAt: partial.publishedAt ?? "2026-07-01T00:00:00.000Z",
    publishedBy: partial.publishedBy ?? null,
  };
}

function campaign(
  partial: Partial<BillingCampaignRow> & Pick<BillingCampaignRow, "id">,
): BillingCampaignRow {
  return {
    id: partial.id,
    slug: partial.slug ?? partial.id,
    name: partial.name ?? "Campaign",
    hypothesis: null,
    startsAt: null,
    endsAt: null,
    offerIds: partial.offerIds ?? [],
    surfaces: partial.surfaces ?? ["partner_nudge"],
    audience: partial.audience ?? "all",
    utmCampaign: partial.utmCampaign ?? null,
    promoCode: partial.promoCode ?? null,
    stripeCouponId: partial.stripeCouponId ?? null,
    successMetric: null,
    status: partial.status ?? "live",
    effectiveStatus: partial.effectiveStatus ?? "live",
    createdAt: "2026-07-01T00:00:00.000Z",
    updatedAt: "2026-07-10T00:00:00.000Z",
    publishedAt: "2026-07-01T00:00:00.000Z",
    publishedBy: null,
  };
}

describe("gtm checkout resolution", () => {
  it("resolves monthly price and trial override from live offer", () => {
    const offers = [
      offer({
        id: "1",
        planId: "saas_family",
        slug: "family_e2e",
        stripePriceIdMonthly: "price_family_e2e",
        trialDaysOverride: 21,
      }),
    ];
    const hit = resolveLiveOfferForCheckout({
      offerSlug: "family_e2e",
      planId: "saas_family",
      offers,
    });
    expect(hit?.priceId).toBe("price_family_e2e");
    expect(hit?.offer.trialDaysOverride).toBe(21);
  });

  it("refuses a yearly checkout when the offer has no yearly price id", () => {
    const yearlyMissing = offer({
      id: "1",
      planId: "saas_pro",
      slug: "solo_e2e",
      stripePriceIdMonthly: "price_solo_mo",
    });
    yearlyMissing.stripePriceIdYearly = null;
    const offers = [yearlyMissing];
    expect(() =>
      resolveLiveOfferForCheckout({
        offerSlug: "solo_e2e",
        planId: "saas_pro",
        offers,
        preferInterval: "year",
      }),
    ).toThrow("YEARLY_PRICE_NOT_CONFIGURED");
  });

  it("prefers yearly interval when requested", () => {
    const offers = [
      offer({
        id: "1",
        planId: "saas_pro",
        slug: "solo_e2e",
        stripePriceIdMonthly: "price_solo_mo",
        stripePriceIdYearly: "price_solo_yr",
      }),
    ];
    expect(
      resolveLiveOfferForCheckout({
        offerSlug: "solo_e2e",
        planId: "saas_pro",
        offers,
        preferInterval: "year",
      })?.priceId,
    ).toBe("price_solo_yr");
  });

  it("resolves stripe coupon for checkout discounts path", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_e2e",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      promoCode: "FAMILY20",
      stripeCouponId: "coup_family20",
    });
    expect(
      resolvePromotionForOfferSlug({
        offerSlug: "family_e2e",
        campaigns: [camp],
        offers: [family],
      }),
    ).toEqual({
      promoCode: "FAMILY20",
      stripeCouponId: "coup_family20",
      campaignSlug: "c1",
    });
  });

  it("rejects draft offers for checkout", () => {
    const offers = [
      offer({
        id: "1",
        planId: "saas_family",
        slug: "family_draft",
        status: "draft",
      }),
    ];
    expect(
      resolveLiveOfferForCheckout({
        offerSlug: "family_draft",
        planId: "saas_family",
        offers,
      }),
    ).toBeNull();
  });

  it("rejects client coupon ids that are not on a live campaign", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_e2e",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      stripeCouponId: "coup_live",
    });
    expect(() =>
      resolveCheckoutPromotionFromCatalog({
        couponId: "coup_secret_100_off",
        campaigns: [camp],
        offers: [family],
      }),
    ).toThrow("INVALID_CHECKOUT_COUPON");
  });

  it("allows client coupon only when allowlisted on a live campaign", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_e2e",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      promoCode: "FAMILY20",
      stripeCouponId: "coup_family20",
    });
    expect(
      resolveCheckoutPromotionFromCatalog({
        couponId: "coup_family20",
        promoCode: "CUSTOM",
        campaigns: [camp],
        offers: [family],
      }),
    ).toEqual({
      stripeCouponId: "coup_family20",
      promoCode: "CUSTOM",
      campaignSlug: "c1",
    });
  });

  it("applies offer-linked coupon without client coupon id", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_e2e",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      promoCode: "FAMILY20",
      stripeCouponId: "coup_family20",
    });
    expect(
      resolveCheckoutPromotionFromCatalog({
        offerSlug: "family_e2e",
        campaigns: [camp],
        offers: [family],
      }),
    ).toEqual({
      stripeCouponId: "coup_family20",
      promoCode: "FAMILY20",
      campaignSlug: "c1",
    });
  });

  it("does not treat bare promo as an auto-applied coupon", () => {
    expect(
      resolveCheckoutPromotionFromCatalog({
        promoCode: "ANYTHING",
        campaigns: [],
        offers: [],
      }),
    ).toEqual({
      stripeCouponId: null,
      promoCode: "ANYTHING",
      campaignSlug: null,
    });
  });

  it("applies a live campaign coupon when promoCode matches", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_e2e",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      promoCode: "FAMILY20",
      stripeCouponId: "coup_family20",
    });
    expect(
      resolveCheckoutPromotionFromCatalog({
        promoCode: "family20",
        campaigns: [camp],
        offers: [family],
      }),
    ).toEqual({
      stripeCouponId: "coup_family20",
      promoCode: "family20",
      campaignSlug: "c1",
    });
  });
});
