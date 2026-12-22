import { describe, expect, it } from "vitest";

import {
  convertYahooPriceToEur,
  normalizeYahooQuoteCurrency,
  yahooPriceInMajorUnit,
} from "@/lib/captain/pricing/yahoo-quote-currency-shared";

describe("normalizeYahooQuoteCurrency", () => {
  it("maps London pence (GBp / GBX) to GBP with a 100 divisor", () => {
    expect(normalizeYahooQuoteCurrency("GBp")).toEqual({
      currency: "GBP",
      minorUnitDivisor: 100,
    });
    expect(normalizeYahooQuoteCurrency("GBX")).toEqual({
      currency: "GBP",
      minorUnitDivisor: 100,
    });
  });

  it("keeps whole-pound GBP as the major unit", () => {
    expect(normalizeYahooQuoteCurrency("GBP")).toEqual({
      currency: "GBP",
      minorUnitDivisor: 1,
    });
  });

  it("maps ZAc and ILA minor units", () => {
    expect(normalizeYahooQuoteCurrency("ZAc")).toEqual({
      currency: "ZAR",
      minorUnitDivisor: 100,
    });
    expect(normalizeYahooQuoteCurrency("ILA")).toEqual({
      currency: "ILS",
      minorUnitDivisor: 100,
    });
  });

  it("accepts any ISO code (JPY, CAD, SEK) as-is", () => {
    expect(normalizeYahooQuoteCurrency("jpy")).toEqual({
      currency: "JPY",
      minorUnitDivisor: 1,
    });
    expect(normalizeYahooQuoteCurrency("CAD")?.currency).toBe("CAD");
    expect(normalizeYahooQuoteCurrency("SEK")?.currency).toBe("SEK");
  });

  it("returns null for a missing or malformed code instead of assuming EUR", () => {
    expect(normalizeYahooQuoteCurrency(undefined)).toBeNull();
    expect(normalizeYahooQuoteCurrency("")).toBeNull();
    expect(normalizeYahooQuoteCurrency("EURO")).toBeNull();
  });
});

describe("convertYahooPriceToEur", () => {
  it("converts a SIX CHF quote with the real CHF→EUR rate", () => {
    const chf = normalizeYahooQuoteCurrency("CHF");
    if (!chf) throw new Error("expected CHF");
    // ECB 30 Sep 2026: 1 EUR = 0.9478 CHF → 1 CHF = 1.0551 EUR.
    expect(convertYahooPriceToEur(74.88, chf, 1.0551)).toBeCloseTo(79.006, 2);
  });

  it("divides pence by 100 before FX", () => {
    const gbp = normalizeYahooQuoteCurrency("GBp");
    if (!gbp) throw new Error("expected GBp");
    expect(yahooPriceInMajorUnit(3520, gbp)).toBe(35.2);
    expect(convertYahooPriceToEur(3520, gbp, 1.1701)).toBeCloseTo(41.19, 2);
  });

  it("returns EUR prices unchanged without a rate", () => {
    const eur = normalizeYahooQuoteCurrency("EUR");
    if (!eur) throw new Error("expected EUR");
    expect(convertYahooPriceToEur(63.2, eur, null)).toBe(63.2);
  });

  it("returns null when the rate is unknown (no guessed factor)", () => {
    const jpy = normalizeYahooQuoteCurrency("JPY");
    if (!jpy) throw new Error("expected JPY");
    expect(convertYahooPriceToEur(2925, jpy, null)).toBeNull();
    expect(convertYahooPriceToEur(2925, jpy, 0)).toBeNull();
    expect(convertYahooPriceToEur(2925, jpy, Number.NaN)).toBeNull();
  });
});
