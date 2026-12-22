import { describe, expect, it } from "vitest";

import {
  marketingLegalHrefs,
  marketingLegalHrefsWithHandoff,
  PRODUCTION_MARKETING_ORIGIN,
  resolveMarketingLegalBaseOrigin,
  stripeCheckoutLegalSubmitMessage,
  withMarketingHandoffQueryParams,
} from "./legal-urls-shared";

describe("resolveMarketingLegalBaseOrigin", () => {
  it("prefers cutover marketing URL", () => {
    expect(
      resolveMarketingLegalBaseOrigin({
        marketingSiteUrl: "https://www.example.com",
        publicMarketingSiteUrl: "https://other.example.com",
      }),
    ).toBe("https://www.example.com");
  });

  it("uses public marketing URL when cutover unset", () => {
    expect(
      resolveMarketingLegalBaseOrigin({
        publicMarketingSiteUrl: "https://www.example.com",
      }),
    ).toBe("https://www.example.com");
  });

  it("defaults production product hosts to www.westara.io", () => {
    expect(
      resolveMarketingLegalBaseOrigin({
        productPublicOrigin: "https://app.westara.io",
      }),
    ).toBe(PRODUCTION_MARKETING_ORIGIN);
  });

  it("defaults NODE_ENV production without URLs to www.westara.io", () => {
    expect(resolveMarketingLegalBaseOrigin({ nodeEnv: "production" })).toBe(
      PRODUCTION_MARKETING_ORIGIN,
    );
  });

  it("uses local marketing origin in development", () => {
    expect(resolveMarketingLegalBaseOrigin({ nodeEnv: "development" })).toBe(
      "http://localhost:3004",
    );
  });
});

describe("marketingLegalHrefs", () => {
  it("builds privacy imprint terms paths", () => {
    const hrefs = marketingLegalHrefs("https://www.westara.io");
    expect(hrefs.privacyHref).toBe("https://www.westara.io/privacy");
    expect(hrefs.imprintHref).toBe("https://www.westara.io/imprint");
    expect(hrefs.termsHref).toBe("https://www.westara.io/terms");
  });
});

describe("withMarketingHandoffQueryParams", () => {
  it("appends theme and locale without clobbering existing", () => {
    expect(
      withMarketingHandoffQueryParams("https://www.westara.io/privacy", {
        theme: "dark",
        locale: "de",
      }),
    ).toBe("https://www.westara.io/de/privacy?theme=dark");
    expect(
      withMarketingHandoffQueryParams(
        "https://www.westara.io/terms?theme=light",
        { theme: "dark", locale: "fr" },
      ),
    ).toBe("https://www.westara.io/fr/terms?theme=light");
  });
});

describe("marketingLegalHrefsWithHandoff", () => {
  it("returns base paths when no handoff", () => {
    expect(marketingLegalHrefsWithHandoff("https://www.westara.io")).toEqual(
      marketingLegalHrefs("https://www.westara.io"),
    );
  });

  it("stamps theme + locale on all legal URLs", () => {
    const hrefs = marketingLegalHrefsWithHandoff("https://www.westara.io", {
      theme: "system",
      locale: "de",
    });
    expect(hrefs.privacyHref).toContain("theme=system");
    expect(hrefs.privacyHref).toContain("/de/privacy");
    expect(hrefs.termsHref).toMatch(/\/de\/terms\?/);
    expect(hrefs.imprintHref).toMatch(/\/de\/imprint\?/);
  });
});

describe("stripeCheckoutLegalSubmitMessage", () => {
  it("is a short reminder with terms, privacy, 14-day and § 356 (EN+DE)", () => {
    const hrefs = marketingLegalHrefs("https://www.westara.io");
    for (const locale of ["en", "de"] as const) {
      const msg = stripeCheckoutLegalSubmitMessage(hrefs, locale);
      expect(msg).toContain("/terms");
      expect(msg).toContain("/privacy");
      expect(msg).toMatch(/14|Widerruf|withdrawal/i);
      expect(msg).toMatch(/356/);
      // Stripe custom_text.submit limit is 1200. Production URLs stay well under it.
      expect(msg.length).toBeLessThan(1200);
    }
    const de = stripeCheckoutLegalSubmitMessage(hrefs, "de");
    const en = stripeCheckoutLegalSubmitMessage(hrefs, "en");
    expect(de).toMatch(/Widerruf/);
    expect(de).toContain(
      "Endpreise. Gemäß § 19 UStG (Kleinunternehmerregelung) wird keine Umsatzsteuer berechnet.",
    );
    expect(de).not.toContain("German small business scheme");
    expect(en).toContain(
      "Final prices. No VAT is charged under Section 19 UStG (German small business scheme).",
    );
    expect(en).not.toContain("Kleinunternehmerregelung");
  });
});
