import { describe, expect, it } from "vitest";

import {
  eurCloseForPriceHistory,
  nativePriceFromCacheRow,
  priceApplyFxCurrencies,
} from "@/lib/captain/pricing/price-cache-native-shared";

/** ECB 30 Sep 2026: CHF per unit. */
const CHF_PER_USD = 0.9478 / 1.1355; // 0.8347
const CHF_PER_EUR = 0.9478;
/** $100 stock in the EUR cache. */
const CACHE_EUR = 100 / 1.1355; // €88.07

describe("priceApplyFxCurrencies", () => {
  it("adds the cache currency (EUR) when no holding is in EUR", () => {
    expect(priceApplyFxCurrencies(["USD", "chf"], ["EUR", "EUR"])).toEqual([
      "USD",
      "CHF",
      "EUR",
    ]);
  });
});

describe("nativePriceFromCacheRow", () => {
  it("CHF base, USD stock, no EUR holding: 100 × $100 = CHF 8,347 (was 8,807)", () => {
    const fxToBase = new Map([
      ["CHF", 1],
      ["USD", CHF_PER_USD],
      ["EUR", CHF_PER_EUR],
    ]);
    const native = nativePriceFromCacheRow({
      price: CACHE_EUR,
      cacheCurrency: "EUR",
      holdingCurrency: "USD",
      baseCurrency: "CHF",
      fxToBase,
    });
    expect(native).toBeCloseTo(100, 6);
    const valueChf = 100 * (native ?? 0) * CHF_PER_USD;
    expect(valueChf).toBeCloseTo(8347, 0);
  });

  it("returns null (stale) instead of reading EUR as base when EUR→base is missing", () => {
    // Old code: fxToBase.get("EUR") ?? 1 → $105.51 → CHF 8,807 (+5.5%).
    const fxToBase = new Map([
      ["CHF", 1],
      ["USD", CHF_PER_USD],
    ]);
    expect(
      nativePriceFromCacheRow({
        price: CACHE_EUR,
        cacheCurrency: "EUR",
        holdingCurrency: "USD",
        baseCurrency: "CHF",
        fxToBase,
      }),
    ).toBeNull();
  });

  it("returns null when the holding currency rate is missing (no ×1)", () => {
    expect(
      nativePriceFromCacheRow({
        price: 16.41,
        cacheCurrency: "EUR",
        holdingCurrency: "JPY",
        baseCurrency: "EUR",
        fxToBase: new Map([["EUR", 1]]),
      }),
    ).toBeNull();
  });

  it("EUR base keeps working for EUR and USD holdings", () => {
    const fxToBase = new Map([
      ["EUR", 1],
      ["USD", 1 / 1.1355],
    ]);
    expect(
      nativePriceFromCacheRow({
        price: 63.2,
        cacheCurrency: "EUR",
        holdingCurrency: "EUR",
        baseCurrency: "EUR",
        fxToBase,
      }),
    ).toBe(63.2);
    expect(
      nativePriceFromCacheRow({
        price: CACHE_EUR,
        cacheCurrency: "EUR",
        holdingCurrency: "USD",
        baseCurrency: "EUR",
        fxToBase,
      }),
    ).toBeCloseTo(100, 6);
  });
});

describe("eurCloseForPriceHistory", () => {
  it("records the applied EUR cache mark, not the user's base price", () => {
    expect(
      eurCloseForPriceHistory({
        cachePrice: 88.07,
        cacheCurrency: "EUR",
        markApplied: true,
      }),
    ).toBe(88.07);
  });

  it("skips rejected/stale marks and non-EUR cache rows", () => {
    expect(
      eurCloseForPriceHistory({
        cachePrice: 88.07,
        cacheCurrency: "EUR",
        markApplied: false,
      }),
    ).toBeNull();
    expect(
      eurCloseForPriceHistory({
        cachePrice: 100,
        cacheCurrency: "USD",
        markApplied: true,
      }),
    ).toBeNull();
  });
});
