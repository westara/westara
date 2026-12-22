import { describe, expect, it } from "vitest";
import {
  findGtmPublishClaimViolation,
  formatGtmClaimBlockedError,
  GTM_PUBLISH_COPY_FIELDS,
  gtmClaimBlockedPublicMessage,
} from "./gtm-claim-lint-shared";
import { DEFAULT_OFFER_SEED } from "./gtm-shared";

/** Copy lock 2026-10-24 — six fields × two plans, byte-for-byte. */
const CALLA_LOCK = {
  solo_default: {
    displayPriceDe: "12,99 €/Mo. · 99 €/Jahr",
    displayPriceEn: "€12.99/mo · €99/yr",
    benefitLineDe: "KI, Datei-Import (CSV/CAMT), 150 Anlagen, volle Berichte",
    benefitLineEn: "AI, file import (CSV/CAMT), 150 investments, full reports",
    ctaLabelDe: "Solo-Test starten",
    ctaLabelEn: "Start Solo trial",
  },
  family_default: {
    displayPriceDe: "17,99 €/Mo. · 139 €/Jahr",
    displayPriceEn: "€17.99/mo · €139/yr",
    benefitLineDe:
      "Bis zu 6 eigene Logins, unbegrenzte Anlagen, Familien-Filter",
    benefitLineEn: "Up to 6 own logins, unlimited investments, Family filter",
    ctaLabelDe: "Familie wählen",
    ctaLabelEn: "Choose Family",
  },
} as const;

const FORBIDDEN =
  /Bank-Import|bank import|Bankabruf|inkl\. MwSt|incl\. VAT|zzgl\. MwSt|Familien-Test|Family trial/;

describe("DEFAULT_OFFER_SEED copy lock", () => {
  it("matches the locked price, benefit, and CTA strings", () => {
    for (const [slug, locked] of Object.entries(CALLA_LOCK)) {
      const seed = DEFAULT_OFFER_SEED.find((row) => row.slug === slug);
      expect(seed, slug).toBeDefined();
      for (const field of GTM_PUBLISH_COPY_FIELDS) {
        expect(seed?.[field], `${slug}.${field}`).toBe(locked[field]);
        expect(seed?.[field], `${slug}.${field}`).not.toMatch(FORBIDDEN);
      }
      expect(findGtmPublishClaimViolation(seed ?? {}), slug).toBeNull();
    }
  });
});

describe("findGtmPublishClaimViolation", () => {
  it("blocks VAT and bank claims and allows Solo trial", () => {
    expect(
      findGtmPublishClaimViolation({
        displayPriceDe: "12,99 €/Mo. inkl. MwSt.",
      })?.rule,
    ).toBe("vat");
    expect(
      findGtmPublishClaimViolation({
        displayPriceEn: "€12.99/mo incl. VAT",
      })?.rule,
    ).toBe("vat");
    expect(
      findGtmPublishClaimViolation({
        benefitLineDe: "KI, Bank-Import, 150 Anlagen",
      })?.rule,
    ).toBe("bank");
    expect(
      findGtmPublishClaimViolation({
        benefitLineEn: "AI, bank import, 150 investments",
      })?.rule,
    ).toBe("bank");
    expect(
      findGtmPublishClaimViolation({
        benefitLineEn: "finAPI live read",
      })?.rule,
    ).toBe("bank");
    expect(
      findGtmPublishClaimViolation({
        ctaLabelEn: "Start Family trial",
      })?.rule,
    ).toBe("family-trial");
    expect(
      findGtmPublishClaimViolation({
        ctaLabelDe: "Familien-Test starten",
      })?.rule,
    ).toBe("family-trial");
    expect(
      findGtmPublishClaimViolation({
        ctaLabelEn: "Start Solo trial",
        benefitLineDe:
          "KI, Datei-Import (CSV/CAMT), 150 Anlagen, volle Berichte",
      }),
    ).toBeNull();
    expect(findGtmPublishClaimViolation({})).toBeNull();
  });

  it("formats a publish 400 without echoing the offer text", () => {
    const hit = findGtmPublishClaimViolation({
      displayPriceDe: "12,99 € inkl. MwSt.",
    });
    expect(hit).not.toBeNull();
    if (!hit) return;
    const code = formatGtmClaimBlockedError(hit, "solo_default");
    expect(code).toBe("GTM_CLAIM_BLOCKED|displayPriceDe|vat|solo_default");
    expect(code).not.toMatch(/MwSt/);
    expect(gtmClaimBlockedPublicMessage(code)).toBe(
      "Cannot publish. Blocked VAT claim in displayPriceDe (solo_default).",
    );
    expect(gtmClaimBlockedPublicMessage("OFFER_NOT_FOUND")).toBeNull();
  });
});
