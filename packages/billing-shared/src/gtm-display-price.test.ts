import { describe, expect, it } from "vitest";
import {
  type BillingOfferRow,
  isUsablePublicDisplayPrice,
  pickPublicDisplayPrice,
  resolvePublicPriceLabel,
} from "./gtm-shared";

describe("isUsablePublicDisplayPrice", () => {
  it("accepts catalog and normal DE/EN ladder lines", () => {
    expect(isUsablePublicDisplayPrice("€12.99/mo · €99/yr")).toBe(true);
    expect(isUsablePublicDisplayPrice("€12,99/Mo. · €99/Jahr")).toBe(true);
    expect(isUsablePublicDisplayPrice("12,99 €/Mo. · 99 €/Jahr")).toBe(true);
    expect(isUsablePublicDisplayPrice("17,99 €/Mo. · 139 €/Jahr")).toBe(true);
    expect(isUsablePublicDisplayPrice("€0")).toBe(true);
    expect(isUsablePublicDisplayPrice("0 €")).toBe(true);
  });

  it("rejects E2E / fixture pollution", () => {
    expect(isUsablePublicDisplayPrice("€17,99/Mo. · E2E")).toBe(false);
    expect(isUsablePublicDisplayPrice("€17.99/mo · E2E")).toBe(false);
    expect(isUsablePublicDisplayPrice("E2E only")).toBe(false);
  });

  it("rejects empty or non-price strings", () => {
    expect(isUsablePublicDisplayPrice("")).toBe(false);
    expect(isUsablePublicDisplayPrice(null)).toBe(false);
    expect(isUsablePublicDisplayPrice("coming soon")).toBe(false);
    expect(isUsablePublicDisplayPrice("€17,99/Mo. ·")).toBe(false);
  });
});

describe("pickPublicDisplayPrice", () => {
  it("falls back when live is E2E", () => {
    expect(
      pickPublicDisplayPrice("€17,99/Mo. · E2E", "€17,99/Mo. · €139/Jahr"),
    ).toBe("€17,99/Mo. · €139/Jahr");
  });

  it("keeps good live labels", () => {
    expect(pickPublicDisplayPrice("€17,99/Mo. · €139/Jahr", "fallback")).toBe(
      "€17,99/Mo. · €139/Jahr",
    );
  });

  it("returns empty when both live and fallback are unusable", () => {
    expect(pickPublicDisplayPrice("€17,99/Mo. · E2E", "E2E only")).toBe("");
    expect(pickPublicDisplayPrice(null, "coming soon")).toBe("");
  });
});

describe("resolvePublicPriceLabel", () => {
  const e2eFamily: BillingOfferRow = {
    id: "1",
    slug: "family_e2e",
    name: "Family E2E",
    planId: "saas_family",
    interval: "both",
    stripePriceIdMonthly: null,
    stripePriceIdYearly: null,
    displayPriceEn: "€17.99/mo · E2E",
    displayPriceDe: "€17,99/Mo. · E2E",
    benefitLineEn: null,
    benefitLineDe: null,
    ctaLabelEn: null,
    ctaLabelDe: null,
    badge: null,
    trialDaysOverride: null,
    sortOrder: 1,
    status: "live",
    visibility: "public",
  } as BillingOfferRow;

  it("skips E2E live offers and uses catalog seed", () => {
    const de = resolvePublicPriceLabel({
      planId: "saas_family",
      locale: "de",
      liveOffers: [e2eFamily],
    });
    expect(de).toBe("17,99 €/Mo. · 139 €/Jahr");
    expect(de).not.toMatch(/E2E/i);
  });
});
