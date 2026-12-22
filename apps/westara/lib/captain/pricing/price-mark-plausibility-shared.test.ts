import { describe, expect, it } from "vitest";
import {
  amountToBase,
  avgCostBaseForCacheGuard,
  isPriceMarkImplausible,
  shouldRejectCachedMarkForHolding,
  shouldRejectPriceCacheWrite,
} from "@/lib/captain/pricing/price-mark-plausibility-shared";

describe("amountToBase", () => {
  it("converts with positive FX rate", () => {
    expect(amountToBase(100, 0.92)).toBeCloseTo(92, 5);
    expect(amountToBase(100, 1)).toBe(100);
  });

  it("returns null for non-positive amounts", () => {
    expect(amountToBase(null, 1)).toBeNull();
    expect(amountToBase(0, 1)).toBeNull();
    expect(amountToBase(-5, 1)).toBeNull();
  });

  it("falls back to rate 1 when FX is invalid", () => {
    expect(amountToBase(50, 0)).toBe(50);
    expect(amountToBase(50, Number.NaN)).toBe(50);
  });
});

describe("isPriceMarkImplausible", () => {
  it("accepts marks near avg cost", () => {
    expect(isPriceMarkImplausible({ nextPrice: 63.48, avgCost: 73.11 })).toBe(
      false,
    );
  });

  it("rejects oncology-style ~€4 when cost is ~€73", () => {
    expect(isPriceMarkImplausible({ nextPrice: 4.4, avgCost: 73.11 })).toBe(
      true,
    );
  });

  it("rejects when ~10×+ off previous mark and no avg cost", () => {
    expect(
      isPriceMarkImplausible({ nextPrice: 4.4, previousPrice: 63.48 }),
    ).toBe(true);
    expect(
      isPriceMarkImplausible({ nextPrice: 50, previousPrice: 63.48 }),
    ).toBe(false);
  });

  it("allows recovery when prior mark was wrong but avg cost matches", () => {
    expect(
      isPriceMarkImplausible({
        nextPrice: 63.48,
        previousPrice: 4.4,
        avgCost: 73.11,
      }),
    ).toBe(false);
  });

  it("allows first mark with no reference", () => {
    expect(isPriceMarkImplausible({ nextPrice: 4.4 })).toBe(false);
  });

  it("rejects non-positive next prices", () => {
    expect(isPriceMarkImplausible({ nextPrice: 0, avgCost: 10 })).toBe(true);
    expect(isPriceMarkImplausible({ nextPrice: -1, avgCost: 10 })).toBe(true);
  });
});

describe("shouldRejectCachedMarkForHolding (native units)", () => {
  it("blocks bad cache vs native avg cost on first apply", () => {
    expect(
      shouldRejectCachedMarkForHolding({
        cachedPriceNative: 4.4,
        storedLastPriceNative: null,
        avgCostNative: 73.11,
      }),
    ).toBe(true);
  });

  it("compares USD native to USD cost without mixing EUR lastPrice", () => {
    // Wrong company ~$4.8 vs ~$200 cost → reject
    expect(
      shouldRejectCachedMarkForHolding({
        cachedPriceNative: 4.8,
        storedLastPriceNative: null,
        avgCostNative: 200,
      }),
    ).toBe(true);
    // Healthy mark near cost
    expect(
      shouldRejectCachedMarkForHolding({
        cachedPriceNative: 195,
        storedLastPriceNative: 190,
        avgCostNative: 200,
      }),
    ).toBe(false);
  });

  it("allows good cache", () => {
    expect(
      shouldRejectCachedMarkForHolding({
        cachedPriceNative: 63.48,
        storedLastPriceNative: 61,
        avgCostNative: 73.11,
      }),
    ).toBe(false);
  });
});

describe("shouldRejectPriceCacheWrite (base / EUR units)", () => {
  it("uses base-converted avg cost for first mark", () => {
    const avgCostUsd = 200;
    const usdEur = 0.92;
    const avgCostBase = amountToBase(avgCostUsd, usdEur);
    // Wrong quote ~€4.4 vs ~€184 cost
    expect(
      shouldRejectPriceCacheWrite({
        nextPriceBase: 4.4,
        previousPriceBase: null,
        avgCostBase,
      }),
    ).toBe(true);
    // Good ~€184 quote
    expect(
      shouldRejectPriceCacheWrite({
        nextPriceBase: 184,
        previousPriceBase: null,
        avgCostBase,
      }),
    ).toBe(false);
  });
});

describe("avgCostBaseForCacheGuard", () => {
  it("returns native amount for base currency", () => {
    expect(
      avgCostBaseForCacheGuard({
        avgCostNative: 73.11,
        holdingCurrency: "EUR",
        baseCurrency: "EUR",
        fxRateToBase: 1,
        fxTrusted: true,
      }),
    ).toBe(73.11);
  });

  it("converts trusted non-base FX", () => {
    expect(
      avgCostBaseForCacheGuard({
        avgCostNative: 200,
        holdingCurrency: "USD",
        baseCurrency: "EUR",
        fxRateToBase: 0.92,
        fxTrusted: true,
      }),
    ).toBeCloseTo(184, 5);
  });

  it("omits cost when FX is missing/untrusted (never treat USD as EUR)", () => {
    expect(
      avgCostBaseForCacheGuard({
        avgCostNative: 200,
        holdingCurrency: "USD",
        baseCurrency: "EUR",
        fxRateToBase: 1,
        fxTrusted: false,
      }),
    ).toBeNull();
    expect(
      avgCostBaseForCacheGuard({
        avgCostNative: 200,
        holdingCurrency: "JPY",
        baseCurrency: "EUR",
        fxRateToBase: null,
        fxTrusted: true,
      }),
    ).toBeNull();
  });
});
