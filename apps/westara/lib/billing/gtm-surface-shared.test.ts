import { describe, expect, it } from "vitest";

import type {
  BillingCampaignRow,
  BillingOfferRow,
} from "@/lib/billing/gtm-shared";
import {
  audienceMatches,
  buildGtmUpgradeHref,
  buildSurfaceHealthRows,
  resolveGtmSurfacePresentation,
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
    stripePriceIdYearly: partial.stripePriceIdYearly ?? null,
    displayPriceEn: partial.displayPriceEn ?? "€12",
    displayPriceDe: partial.displayPriceDe ?? null,
    benefitLineEn: partial.benefitLineEn ?? null,
    benefitLineDe: partial.benefitLineDe ?? null,
    ctaLabelEn: partial.ctaLabelEn ?? "Start",
    ctaLabelDe: partial.ctaLabelDe ?? null,
    badge: partial.badge ?? null,
    trialDaysOverride: partial.trialDaysOverride ?? null,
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
    hypothesis: partial.hypothesis ?? null,
    startsAt: partial.startsAt ?? null,
    endsAt: partial.endsAt ?? null,
    offerIds: partial.offerIds ?? [],
    surfaces: partial.surfaces ?? ["partner_nudge"],
    audience: partial.audience ?? "all",
    utmCampaign: partial.utmCampaign ?? "test_utm",
    promoCode: partial.promoCode ?? null,
    stripeCouponId: partial.stripeCouponId ?? null,
    successMetric: partial.successMetric ?? null,
    status: partial.status ?? "live",
    effectiveStatus: partial.effectiveStatus ?? "live",
    createdAt: partial.createdAt ?? "2026-07-01T00:00:00.000Z",
    updatedAt: partial.updatedAt ?? "2026-07-10T00:00:00.000Z",
    publishedAt: partial.publishedAt ?? "2026-07-01T00:00:00.000Z",
    publishedBy: partial.publishedBy ?? null,
  };
}

describe("gtm-surface-shared", () => {
  it("matches audiences", () => {
    expect(audienceMatches("all", {})).toBe(true);
    expect(audienceMatches("free", { planId: "saas_free" })).toBe(true);
    expect(audienceMatches("free", { planId: "saas_pro" })).toBe(false);
    expect(audienceMatches("solo_only", { planId: "saas_pro" })).toBe(true);
    expect(
      audienceMatches("household_without_partner", {
        planId: "saas_free",
        memberCount: 1,
        pendingInviteCount: 0,
      }),
    ).toBe(true);
    expect(audienceMatches("trial", { subscriptionStatus: "trialing" })).toBe(
      true,
    );
    expect(audienceMatches("trial", { billingMode: "trial" })).toBe(true);
    expect(audienceMatches("trial", { subscriptionStatus: "trial" })).toBe(
      true,
    );
  });

  it("builds upgrade href with offer + utm", () => {
    const href = buildGtmUpgradeHref({
      planId: "saas_family",
      source: "partner_nudge",
      offerSlug: "family_default",
      utmCampaign: "q3",
    });
    expect(href).toContain("/settings/billing");
    expect(href).toContain("plan=family");
    expect(href).toContain("source=partner_nudge");
    expect(href).toContain("offer=family_default");
    expect(href).toContain("utm_campaign=q3");
  });

  it("resolves partner_nudge campaign to Family offer", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_default",
      displayPriceEn: "€17.99/mo",
    });
    const solo = offer({
      id: "o2",
      planId: "saas_pro",
      slug: "solo_default",
    });
    const camp = campaign({
      id: "c1",
      surfaces: ["partner_nudge"],
      offerIds: [solo.id, family.id],
      utmCampaign: "partner_q3",
      effectiveStatus: "live",
    });

    const presentation = resolveGtmSurfacePresentation({
      surface: "partner_nudge",
      campaigns: [camp],
      offers: [solo, family],
      audience: { planId: "saas_pro" },
    });

    expect(presentation?.planId).toBe("saas_family");
    expect(presentation?.offerSlug).toBe("family_default");
    expect(presentation?.upgradeHref).toContain("plan=family");
    expect(presentation?.upgradeHref).toContain("offer=family_default");
    expect(presentation?.utmCampaign).toBe("partner_q3");
    expect(presentation?.upgradeHref).toContain("utm_campaign=partner_q3");
  });

  it("resolves promo for offer slug from live campaign", () => {
    const family = offer({
      id: "o1",
      planId: "saas_family",
      slug: "family_default",
    });
    const camp = campaign({
      id: "c1",
      offerIds: [family.id],
      promoCode: "FAMILY20",
      stripeCouponId: "coup_test",
      effectiveStatus: "live",
      surfaces: ["partner_nudge"],
    });
    expect(
      resolvePromotionForOfferSlug({
        offerSlug: "family_default",
        campaigns: [camp],
        offers: [family],
      }),
    ).toEqual({
      promoCode: "FAMILY20",
      stripeCouponId: "coup_test",
      campaignSlug: camp.slug,
    });
    const health = buildSurfaceHealthRows({
      campaigns: [camp],
      offers: [family],
    });
    const partner = health.find((r) => r.surface === "partner_nudge");
    expect(partner?.live).toBe(true);
    expect(partner?.promoCode).toBe("FAMILY20");
  });

  it("ignores draft campaigns and non-matching surfaces", () => {
    const family = offer({ id: "o1", planId: "saas_family", slug: "f" });
    const draft = campaign({
      id: "c1",
      offerIds: [family.id],
      surfaces: ["partner_nudge"],
      effectiveStatus: "draft",
      status: "draft",
    });
    const wrongSurface = campaign({
      id: "c2",
      offerIds: [family.id],
      surfaces: ["plans"],
      effectiveStatus: "live",
    });
    expect(
      resolveGtmSurfacePresentation({
        surface: "partner_nudge",
        campaigns: [draft, wrongSurface],
        offers: [family],
        audience: {},
      }),
    ).toBeNull();
  });

  it("resolves live offer for checkout by slug + plan", () => {
    const offers = [
      offer({
        id: "o1",
        planId: "saas_family",
        slug: "family_default",
        stripePriceIdMonthly: "price_family_mo",
      }),
    ];
    const hit = resolveLiveOfferForCheckout({
      offerSlug: "family_default",
      planId: "saas_family",
      offers,
    });
    expect(hit?.priceId).toBe("price_family_mo");
    expect(
      resolveLiveOfferForCheckout({
        offerSlug: "family_default",
        planId: "saas_pro",
        offers,
      }),
    ).toBeNull();
  });
});
