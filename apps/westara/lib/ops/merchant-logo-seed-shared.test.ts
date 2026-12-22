import { describe, expect, it } from "vitest";

import { isMerchantCategoryLock } from "@/lib/captain/merchants/merchant-category-lock-shared";
import {
  merchantLogoExtraPinPhrase,
  merchantLogoPhraseFromDomain,
  merchantLogoPinDomain,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";
import {
  MERCHANT_LOGO_SEED_PROBE_LIMIT,
  MERCHANT_LOGO_SEED_TABS,
  MERCHANT_LOGO_SEEDS,
  merchantLogoSeedAliasPhrases,
  merchantLogoSeedProbeOutcome,
  merchantLogoSeedsForLocale,
} from "@/lib/ops/merchant-logo-seed-shared";

const BLOCKED = ["Account transfer", "Miscellaneous", "Other"];

describe("merchant logo seeds", () => {
  it("covers the 11 locales with a shared set and lockable categories", () => {
    expect(MERCHANT_LOGO_SEEDS.length).toBeGreaterThanOrEqual(200);
    expect(MERCHANT_LOGO_SEEDS.length).toBeLessThanOrEqual(230);
    expect(MERCHANT_LOGO_SEED_TABS.map((tab) => tab.id)).toEqual([
      ...CAPTAIN_LOCALES,
    ]);
    expect(MERCHANT_LOGO_SEED_PROBE_LIMIT).toBeLessThanOrEqual(12);

    const ids = MERCHANT_LOGO_SEEDS.map((item) => item.id);
    expect(new Set(ids).size).toBe(ids.length);

    for (const locale of CAPTAIN_LOCALES) {
      const view = merchantLogoSeedsForLocale(locale);
      expect(view.local.length).toBeGreaterThanOrEqual(5);
      expect(view.local.every((item) => item.locale === locale)).toBe(true);
      expect(view.shared.every((item) => item.locale === "shared")).toBe(true);
      expect(view.shared.some((item) => item.name === "Netflix")).toBe(true);
      const domains = [...view.local, ...view.shared].map(
        (item) => item.domain,
      );
      expect(new Set(domains).size).toBe(domains.length);
    }
  });

  it("keeps every category and domain eligible for a pin", () => {
    for (const item of MERCHANT_LOGO_SEEDS) {
      expect(isMerchantCategoryLock(item.category)).toBe(true);
      expect(BLOCKED).not.toContain(item.category);
      expect(merchantLogoPinDomain(item.domain)).toBe(item.domain);
      for (const phrase of item.phrases) {
        expect(merchantLogoExtraPinPhrase(phrase, item.domain)).toBe(phrase);
      }
      expect(merchantLogoSeedAliasPhrases(item, item.domain)).toEqual([
        ...item.phrases,
      ]);
    }
  });

  it("puts local chains ahead of the shared set", () => {
    const german = merchantLogoSeedsForLocale("de");
    expect(german.local.map((item) => item.domain)).toContain("rewe.de");
    expect(german.local.map((item) => item.domain)).not.toContain(
      "netflix.com",
    );
    expect(german.shared.map((item) => item.domain)).toContain("netflix.com");
    expect(
      merchantLogoSeedsForLocale("en").local.map((item) => item.name),
    ).not.toContain("REWE");
    expect(merchantLogoPhraseFromDomain("e.leclerc")).toBeNull();
    expect(merchantLogoPhraseFromDomain("rema1000.dk")).toBeNull();
    expect(
      merchantLogoSeedsForLocale("fr").local.some(
        (item) => item.domain === "e.leclerc",
      ),
    ).toBe(true);
    const amazon = MERCHANT_LOGO_SEEDS.find(
      (item) => item.domain === "amazon.com",
    );
    expect(
      amazon ? merchantLogoSeedAliasPhrases(amazon, amazon.domain) : [],
    ).toEqual(["amzn"]);
  });

  it("treats a file as confirmed and a skip as a stop", () => {
    expect(merchantLogoSeedProbeOutcome("file")).toBe("confirmed");
    expect(merchantLogoSeedProbeOutcome("fresh")).toBe("confirmed");
    expect(merchantLogoSeedProbeOutcome("missing")).toBe("unconfirmed");
    expect(merchantLogoSeedProbeOutcome("skip")).toBe("halt");
  });
});
