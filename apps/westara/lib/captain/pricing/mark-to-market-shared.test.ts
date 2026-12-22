import { describe, expect, it } from "vitest";

import { markHoldingToMarket } from "@/lib/captain/pricing/mark-to-market-shared";

describe("markHoldingToMarket", () => {
  it("computes unrealized P&L from cached native price and base cost basis", () => {
    const result = markHoldingToMarket({
      quantity: 10,
      avgCost: 100,
      costBasisBase: 1000,
      assetClass: "us_equity",
      currency: "USD",
      fxRate: 0.92,
      cachedPriceNative: 120,
      storedLastPriceNative: 90,
      storedLastPrice: 82.8,
      storedMarketValue: 900,
    });

    expect(result.lastPriceNative).toBe(120);
    expect(result.lastPrice).toBeCloseTo(110.4, 4);
    expect(result.marketValue).toBeCloseTo(1104, 4);
    expect(result.costBasis).toBe(1000);
    expect(result.unrealizedPnl).toBeCloseTo(104, 4);
    expect(result.unrealizedPct).toBeCloseTo(10.4, 4);
  });

  it("falls back to stored native last price when cache is empty", () => {
    const result = markHoldingToMarket({
      quantity: 5,
      avgCost: 40,
      assetClass: "etf",
      currency: "EUR",
      fxRate: 1,
      cachedPriceNative: null,
      storedLastPriceNative: 45,
      storedLastPrice: 45,
      storedMarketValue: 225,
    });

    expect(result.lastPriceNative).toBe(45);
    expect(result.marketValue).toBe(225);
    expect(result.unrealizedPnl).toBe(25);
    expect(result.unrealizedPct).toBe(12.5);
  });

  it("uses cost basis as market value when no quote exists", () => {
    const result = markHoldingToMarket({
      quantity: 2,
      avgCost: 50,
      costBasisBase: 100,
      assetClass: "us_equity",
      currency: "USD",
      fxRate: 0.92,
      cachedPriceNative: null,
      storedLastPriceNative: null,
      storedLastPrice: null,
      storedMarketValue: null,
    });

    expect(result.marketValue).toBe(100);
    expect(result.unrealizedPnl).toBe(0);
    expect(result.unrealizedPct).toBe(0);
  });

  it("does not treat base lastPrice as native when FX rate ≠ 1", () => {
    const result = markHoldingToMarket({
      quantity: 10,
      avgCost: 100,
      costBasisBase: 920,
      assetClass: "us_equity",
      currency: "USD",
      fxRate: 0.92,
      cachedPriceNative: null,
      storedLastPriceNative: null,
      // Base EUR mark only — must not be read as USD native (~110 would be wrong unit)
      storedLastPrice: 110,
      storedMarketValue: 1100,
    });

    // No native mark → fall back to stored market value / cost path, not 10×110 USD
    expect(result.lastPriceNative).toBe(0);
    expect(result.marketValue).toBe(1100);
  });

  it("marks cash as native qty × FX, ignoring a leftover EUR market value", () => {
    const result = markHoldingToMarket({
      quantity: 1000,
      avgCost: 1,
      assetClass: "cash",
      currency: "EUR",
      fxRate: 1.08,
      cachedPriceNative: null,
      storedLastPriceNative: 1,
      storedLastPrice: 1,
      storedMarketValue: 1000,
    });

    expect(result.marketValueNative).toBe(1000);
    expect(result.marketValue).toBeCloseTo(1080, 4);
    expect(result.lastPrice).toBeCloseTo(1.08, 4);
  });

  it("keeps signed cash overdraft when converting into a non-EUR base", () => {
    const result = markHoldingToMarket({
      quantity: -500,
      avgCost: 1,
      assetClass: "cash",
      currency: "EUR",
      fxRate: 1.08,
      cachedPriceNative: null,
      storedLastPriceNative: 1,
      storedLastPrice: 1,
      storedMarketValue: 500,
    });

    expect(result.marketValue).toBeCloseTo(-540, 4);
  });
});
