import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import { computePriceFeedStatus } from "@/lib/captain/pricing/instrument-feed-status-shared";
import { priceFeedCacheKey } from "@/lib/captain/pricing/price-lookup-shared";
import { isPriceCacheFresh } from "@/lib/captain/pricing/price-ttl-shared";

import {
  type DemoHoldingPriceFields,
  type DemoPriceCacheFields,
  resolveFleetHoldingPrice,
  resolveHoldingPriceFreshness,
} from "./demo-price-freshness-shared";

const NOW = Date.parse("2026-11-03T12:00:00.000Z");
const OLD_STAMP = "2026-10-31T12:00:00.000Z";
const FRESH_STAMP = "2026-11-03T11:50:00.000Z";

function holding(
  patch: Partial<DemoHoldingPriceFields> = {},
): DemoHoldingPriceFields {
  return {
    assetClass: "bitcoin",
    currency: "EUR",
    quantity: 2,
    avgCost: 80,
    costBasisBase: 160,
    lastPrice: 90,
    lastPriceNative: 90,
    marketValue: 180,
    priceUpdatedAt: OLD_STAMP,
    ...patch,
  };
}

function cache(
  patch: Partial<DemoPriceCacheFields> = {},
): DemoPriceCacheFields {
  return {
    fetchedAt: FRESH_STAMP,
    price: 100,
    currency: "EUR",
    source: "coingecko:bitcoin",
    assetClass: "bitcoin",
    ...patch,
  };
}

function status(
  priceUpdatedAt: Date | string | null,
  lastPrice: number | null,
): string {
  return computePriceFeedStatus({
    assetClass: "bitcoin",
    hasInstrument: true,
    priceUpdatedAt,
    lastPrice,
    now: NOW,
  });
}

describe("resolveHoldingPriceFreshness", () => {
  it("keeps a demo holding live from a fresh price_cache row when its own stamp is old", () => {
    const resolved = resolveHoldingPriceFreshness({
      isDemo: true,
      holding: holding(),
      cache: cache(),
    });

    expect(isPriceCacheFresh(FRESH_STAMP, "bitcoin", NOW)).toBe(true);
    expect(resolved.fromCache).toBe(true);
    expect(resolved.priceApplied).toBe(true);
    expect(resolved.priceUpdatedAt).toBe(FRESH_STAMP);
    expect(resolved.lastPrice).toBe(100);
    expect(resolved.lastPriceNative).toBe(100);
    expect(resolved.marketValue).toBe(200);
    expect(status(resolved.priceUpdatedAt, resolved.lastPrice)).toBe("live");
    expect(status(OLD_STAMP, 90)).toBe("stale");
  });

  it("leaves a non-demo holding on its own stamp and mark", () => {
    const book = holding();
    const row = cache();
    const resolved = resolveHoldingPriceFreshness({
      isDemo: false,
      holding: book,
      cache: row,
    });

    expect(resolved.fromCache).toBe(false);
    expect(resolved.priceApplied).toBe(false);
    expect(resolved.priceUpdatedAt).toBe(book.priceUpdatedAt);
    expect(resolved.lastPrice).toBe(book.lastPrice);
    expect(resolved.lastPriceNative).toBe(book.lastPriceNative);
    expect(resolved.marketValue).toBe(book.marketValue);
    expect(status(resolved.priceUpdatedAt, resolved.lastPrice)).toBe("stale");
  });

  it("moves only the stamp when the cache currency is not the holding currency", () => {
    const resolved = resolveHoldingPriceFreshness({
      isDemo: true,
      holding: holding({
        assetClass: "eu_equity",
        currency: "EUR",
        lastPrice: 180,
        lastPriceNative: 180,
      }),
      cache: cache({
        assetClass: "eu_equity",
        currency: "USD",
        source: "yfinance_fx",
        price: 42,
      }),
    });

    expect(resolved.fromCache).toBe(true);
    expect(resolved.priceApplied).toBe(false);
    expect(resolved.priceUpdatedAt).toBe(FRESH_STAMP);
    expect(resolved.lastPrice).toBe(180);
    expect(status(resolved.priceUpdatedAt, resolved.lastPrice)).not.toBe(
      "stale",
    );
  });

  it("keeps a newer holding stamp ahead of an older cache row", () => {
    const resolved = resolveHoldingPriceFreshness({
      isDemo: true,
      holding: holding({ priceUpdatedAt: FRESH_STAMP, lastPrice: 90 }),
      cache: cache({ fetchedAt: OLD_STAMP, price: 100 }),
    });

    expect(resolved.fromCache).toBe(false);
    expect(resolved.priceUpdatedAt).toBe(FRESH_STAMP);
    expect(resolved.lastPrice).toBe(90);
  });
});

describe("resolveFleetHoldingPrice", () => {
  const row = {
    userId: "demo-user",
    symbol: "BTC",
    assetClass: "bitcoin",
    currency: "EUR",
    avgCost: 80,
    costBasisBase: 160,
    lastPrice: 90,
    lastPriceNative: 90,
    marketValue: 180,
    unrealizedPnl: 20,
    unrealizedPct: 0.125,
    priceUpdatedAt: OLD_STAMP,
  };

  function cacheMap(price = 100) {
    const cached = {
      symbol: "BTC",
      assetClass: "bitcoin",
      fetchedAt: FRESH_STAMP,
      price,
      currency: "EUR",
      source: "coingecko:bitcoin",
    };
    return new Map([
      [priceFeedCacheKey(cached.symbol, cached.assetClass), cached],
    ]);
  }

  it("keeps a non-demo row on the stored mark and formats a Date stamp", () => {
    const stamp = new Date(OLD_STAMP);
    const priced = resolveFleetHoldingPrice({
      demoUserIds: new Set(),
      statementQuote: false,
      priceUnavailable: false,
      quantity: 2,
      row: { ...row, priceUpdatedAt: stamp },
      instrument: null,
      cacheByKey: cacheMap(),
    });

    expect(priced.lastPrice).toBe(90);
    expect(priced.marketValue).toBe(180);
    expect(priced.priceStamp).toBe(stamp);
    expect(priced.priceUpdatedAt).toBe(stamp.toISOString());
  });

  it("applies a newer cache quote only for a demo user", () => {
    const priced = resolveFleetHoldingPrice({
      demoUserIds: new Set(["demo-user"]),
      statementQuote: false,
      priceUnavailable: false,
      quantity: 2,
      row,
      instrument: { assetClass: "bitcoin", pricingTicker: "BTC" },
      cacheByKey: cacheMap(),
    });

    expect(priced.lastPrice).toBe(100);
    expect(priced.lastPriceNative).toBe(100);
    expect(priced.marketValue).toBe(200);
    expect(priced.priceUpdatedAt).toBe(FRESH_STAMP);
  });

  it("leaves a demo statement quote and an unavailable price on the holding", () => {
    const statement = resolveFleetHoldingPrice({
      demoUserIds: new Set(["demo-user"]),
      statementQuote: true,
      priceUnavailable: false,
      quantity: 2,
      row,
      instrument: null,
      cacheByKey: cacheMap(),
    });
    const unavailable = resolveFleetHoldingPrice({
      demoUserIds: new Set(["demo-user"]),
      statementQuote: false,
      priceUnavailable: true,
      quantity: 2,
      row,
      instrument: null,
      cacheByKey: cacheMap(),
    });

    expect(statement.lastPrice).toBe(90);
    expect(statement.priceUpdatedAt).toBe(OLD_STAMP);
    expect(unavailable.lastPrice).toBe(90);
    expect(unavailable.priceStamp).toBe(OLD_STAMP);
  });
});

describe("fleet demo price gate", () => {
  it("reads demo freshness from price_cache and only for demo user ids", () => {
    const fleet = readFileSync(
      resolve(import.meta.dirname, "../fleet/index.ts"),
      "utf8",
    );
    const shared = readFileSync(
      resolve(import.meta.dirname, "./demo-price-freshness-shared.ts"),
      "utf8",
    );
    const server = readFileSync(
      resolve(import.meta.dirname, "./demo-price-freshness.ts"),
      "utf8",
    );
    const instruments = readFileSync(
      resolve(import.meta.dirname, "./instruments.ts"),
      "utf8",
    );

    expect(fleet).toContain("loadFleetDemoPriceBook");
    expect(fleet).toContain("resolveFleetHoldingPrice");
    expect(fleet).not.toContain("demoUserIdsIn");
    expect(shared).toContain("demoUserIds.has(r.userId)");
    expect(shared).toContain("resolveHoldingPriceFreshness");
    expect(server).toContain("demoUserIdsIn");
    expect(instruments).toContain("applyDemoInstrumentFeedFreshness");
    expect(instruments).not.toContain("demoUserIdsIn");
  });
});
