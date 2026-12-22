import { describe, expect, it } from "vitest";

import {
  type BillingOfferRow,
  buildCampaignDeepLink,
  isOpsMarketingTab,
  normalizeSlug,
  parseGtmBillingTab,
  parseOpsBillingPageTab,
  parseOpsMarketingPageTab,
  resolveCampaignEffectiveStatus,
  resolvePublicPriceLabel,
} from "@/lib/billing/gtm-shared";

function offer(
  partial: Partial<BillingOfferRow> & Pick<BillingOfferRow, "planId" | "id">,
): BillingOfferRow {
  return {
    id: partial.id,
    slug: partial.slug ?? partial.id,
    name: partial.name ?? "Offer",
    planId: partial.planId,
    interval: partial.interval ?? "both",
    stripePriceIdMonthly: partial.stripePriceIdMonthly ?? null,
    stripePriceIdYearly: partial.stripePriceIdYearly ?? null,
    displayPriceEn: partial.displayPriceEn ?? null,
    displayPriceDe: partial.displayPriceDe ?? null,
    benefitLineEn: partial.benefitLineEn ?? null,
    benefitLineDe: partial.benefitLineDe ?? null,
    ctaLabelEn: partial.ctaLabelEn ?? null,
    ctaLabelDe: partial.ctaLabelDe ?? null,
    badge: partial.badge ?? null,
    trialDaysOverride: partial.trialDaysOverride ?? null,
    visibility: partial.visibility ?? "public",
    status: partial.status ?? "live",
    sortOrder: partial.sortOrder ?? 0,
    createdAt: partial.createdAt ?? new Date().toISOString(),
    updatedAt: partial.updatedAt ?? new Date().toISOString(),
    publishedAt: partial.publishedAt ?? null,
    publishedBy: partial.publishedBy ?? null,
  };
}

describe("gtm-shared", () => {
  it("normalizes slugs", () => {
    expect(normalizeSlug(" Family Annual! ")).toBe("family_annual");
    expect(normalizeSlug("___x__")).toBe("x");
  });

  it("resolves campaign effective status from window", () => {
    const now = new Date("2026-07-15T12:00:00.000Z");
    expect(
      resolveCampaignEffectiveStatus(
        "live",
        "2026-07-01T00:00:00.000Z",
        "2026-07-31T00:00:00.000Z",
        now,
      ),
    ).toBe("live");
    expect(
      resolveCampaignEffectiveStatus(
        "live",
        "2026-08-01T00:00:00.000Z",
        "2026-08-31T00:00:00.000Z",
        now,
      ),
    ).toBe("scheduled");
    expect(
      resolveCampaignEffectiveStatus(
        "live",
        "2026-06-01T00:00:00.000Z",
        "2026-06-30T00:00:00.000Z",
        now,
      ),
    ).toBe("ended");
    expect(
      resolveCampaignEffectiveStatus(
        "scheduled",
        "2026-07-01T00:00:00.000Z",
        null,
        now,
      ),
    ).toBe("live");
    expect(resolveCampaignEffectiveStatus("draft", null, null, now)).toBe(
      "draft",
    );
  });

  it("prefers live public offer display over env", () => {
    const liveOffers = [
      offer({
        id: "1",
        planId: "saas_family",
        displayPriceEn: "€17.99/mo · €139/yr",
        displayPriceDe: "€17,99/Mo.",
        sortOrder: 1,
      }),
    ];
    expect(
      resolvePublicPriceLabel({
        planId: "saas_family",
        locale: "en",
        liveOffers,
      }),
    ).toBe("€17.99/mo · €139/yr");
    expect(
      resolvePublicPriceLabel({
        planId: "saas_pro",
        locale: "en",
        liveOffers,
      }),
    ).toBe("€12.99/mo · €99/yr"); // catalog seed when no live pro offer
  });

  it("builds campaign deep links", () => {
    const partnerLink = buildCampaignDeepLink({
      baseUrl: "https://app.example",
      surface: "partner_nudge",
      utmCampaign: "q3_family",
    });
    expect(partnerLink).toContain("/settings/billing");
    expect(partnerLink).toContain("plan=family");
    expect(partnerLink).toContain("source=partner_nudge");
    expect(
      buildCampaignDeepLink({
        baseUrl: "https://app.example/",
        surface: "plans",
        offerSlug: "family_default",
        utmCampaign: "launch",
      }),
    ).toBe(
      "https://app.example/plans?offer=family_default&utm_campaign=launch",
    );
  });

  it("parses billing workspace tabs", () => {
    expect(parseGtmBillingTab("offers")).toBe("offers");
    expect(parseGtmBillingTab("nope")).toBe("live");
  });
});

describe("ops page tab parsers", () => {
  it("parses grants page tabs (always exceptions)", () => {
    expect(parseOpsBillingPageTab("exceptions")).toBe("exceptions");
    expect(parseOpsBillingPageTab("offers")).toBe("exceptions");
    expect(parseOpsBillingPageTab(null)).toBe("exceptions");
  });

  it("parses marketing page tabs", () => {
    expect(parseOpsMarketingPageTab("campaigns")).toBe("campaigns");
    expect(parseOpsMarketingPageTab("activation")).toBe("activation");
    expect(parseOpsMarketingPageTab("notes")).toBe("notes");
    expect(parseOpsMarketingPageTab("live")).toBe("live");
    expect(parseOpsMarketingPageTab("catalog")).toBe("offers");
    expect(parseOpsMarketingPageTab("overview")).toBe("live");
    expect(parseOpsMarketingPageTab("nope")).toBe("live");
    expect(isOpsMarketingTab("catalog")).toBe(true);
    expect(isOpsMarketingTab("live")).toBe(true);
    expect(isOpsMarketingTab("activation")).toBe(true);
    expect(isOpsMarketingTab("notes")).toBe(true);
    expect(isOpsMarketingTab("exceptions")).toBe(false);
  });
});
