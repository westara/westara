/**
 * Demo tenants are left out of the price cron, so a holding's own stamp goes
 * stale while the shared `price_cache` row stays current. For a demo book,
 * the badge follows that row when it is newer than the holding stamp. When
 * the cached quote is in the holding currency and the stored marks are 1:1
 * (no FX split), the displayed mark follows the same row.
 *
 * Non-demo callers get the holding fields back unchanged.
 */

import { isBitcoinAssetClass } from "@/lib/captain/core/asset-class-shared";
import { isCoingeckoSourcedRow } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { markHoldingToMarket } from "@/lib/captain/pricing/mark-to-market-shared";
import {
  isLegacyYahooCacheSource,
  isPriceCacheE2eStub,
} from "@/lib/captain/pricing/price-cache-source-shared";
import { resolveHoldingPriceCache } from "@/lib/captain/pricing/price-lookup-shared";
import { parsePriceTimestamp } from "@/lib/captain/pricing/price-ttl-shared";
import { isSharedRowFetchedAfterFix } from "@/lib/captain/pricing/shared-price-guard-shared";

export type DemoHoldingPriceFields = {
  assetClass: string;
  currency: string;
  quantity: number;
  avgCost: number | null;
  costBasisBase: number | null;
  lastPrice: number | null;
  lastPriceNative: number | null;
  marketValue: number | null;
  priceUpdatedAt: Date | string | null;
};

export type DemoPriceCacheFields = {
  fetchedAt: Date | string | null;
  price: number | null;
  currency: string | null;
  source?: string | null;
  assetClass: string;
};

export type DemoHoldingPriceResolution = {
  /** True when the badge stamp is the shared cache row, not the holding. */
  fromCache: boolean;
  /** True when last price and market value were taken from the cache row. */
  priceApplied: boolean;
  priceUpdatedAt: Date | string | null;
  lastPrice: number | null;
  lastPriceNative: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
};

function upper(value: string | null | undefined): string {
  return (value ?? "").trim().toUpperCase();
}

function sameUnitMarks(a: number | null, b: number | null): boolean {
  if (a == null || b == null) return true;
  if (!(a > 0) || !(b > 0)) return true;
  const scale = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) / scale < 1e-6;
}

function unchanged(
  holding: DemoHoldingPriceFields,
): DemoHoldingPriceResolution {
  return {
    fromCache: false,
    priceApplied: false,
    priceUpdatedAt: holding.priceUpdatedAt,
    lastPrice: holding.lastPrice,
    lastPriceNative: holding.lastPriceNative,
    marketValue: holding.marketValue,
    unrealizedPnl: null,
    unrealizedPct: null,
  };
}

function cacheIgnored(
  holding: DemoHoldingPriceFields,
  cache: DemoPriceCacheFields,
): boolean {
  if (cache.fetchedAt == null) return true;
  if (isPriceCacheE2eStub(cache.source)) return true;
  const holdingCoin = isBitcoinAssetClass(holding.assetClass);
  const cacheCoin = isBitcoinAssetClass(cache.assetClass);
  if (holdingCoin !== cacheCoin) return true;
  if (!holdingCoin && isCoingeckoSourcedRow(cache)) return true;
  return false;
}

/**
 * Resolve the stamp and mark a holdings row should show.
 * `isDemo: false` returns the holding fields. Callers must pass that flag
 * from the demo-tenant check (`notDemoUserSql` / `demoUserIdsIn`).
 */
export function resolveHoldingPriceFreshness(input: {
  isDemo: boolean;
  holding: DemoHoldingPriceFields;
  cache: DemoPriceCacheFields | null;
}): DemoHoldingPriceResolution {
  const { holding } = input;
  if (!input.isDemo || input.cache == null) return unchanged(holding);
  if (holding.assetClass === "cash" || holding.assetClass === "other") {
    return unchanged(holding);
  }
  const cache = input.cache;
  if (cacheIgnored(holding, cache)) return unchanged(holding);

  const cacheMs = parsePriceTimestamp(cache.fetchedAt);
  const holdingMs = parsePriceTimestamp(holding.priceUpdatedAt);
  if (cacheMs == null) return unchanged(holding);
  // A reseed stamp that is still newer than the shared row stays. The cron
  // gap only hurts once the holding stamp falls behind the cache.
  if (holdingMs != null && holdingMs > cacheMs) return unchanged(holding);

  const price = cache.price;
  const currencyMatches =
    upper(cache.currency).length > 0 &&
    upper(cache.currency) === upper(holding.currency);
  const canApplyPrice =
    currencyMatches &&
    price != null &&
    Number.isFinite(price) &&
    price > 0 &&
    isSharedRowFetchedAfterFix(cache.fetchedAt) &&
    !isLegacyYahooCacheSource(cache.source) &&
    sameUnitMarks(holding.lastPrice, holding.lastPriceNative);

  if (!canApplyPrice) {
    return {
      ...unchanged(holding),
      fromCache: true,
      priceUpdatedAt: cache.fetchedAt,
    };
  }

  const marked = markHoldingToMarket({
    quantity: holding.quantity,
    avgCost: holding.avgCost,
    costBasisBase: holding.costBasisBase,
    assetClass: holding.assetClass,
    currency: holding.currency,
    fxRate: 1,
    cachedPriceNative: price,
    storedLastPriceNative: holding.lastPriceNative,
    storedLastPrice: holding.lastPrice,
    storedMarketValue: holding.marketValue,
  });

  return {
    fromCache: true,
    priceApplied: true,
    priceUpdatedAt: cache.fetchedAt,
    lastPrice: marked.lastPrice,
    lastPriceNative: marked.lastPriceNative,
    marketValue: marked.marketValue,
    unrealizedPnl: marked.unrealizedPnl,
    unrealizedPct: marked.unrealizedPct,
  };
}

/** Shared `price_cache` columns Fleet already loaded for the day-change pass. */
export type FleetDemoCacheRow = {
  symbol: string;
  assetClass: string;
  fetchedAt: Date | string | null;
  price: string | number | null;
  currency: string | null;
  source: string | null;
};

/** Stored holding fields the fleet row price pass reads. */
export type FleetHoldingPriceSource = {
  userId: string;
  symbol: string;
  assetClass: string;
  currency: string | null;
  avgCost: string | number | null;
  costBasisBase: string | number | null;
  lastPrice: string | number | null;
  lastPriceNative: string | number | null;
  marketValue: string | number | null;
  unrealizedPnl: string | number | null;
  unrealizedPct: string | number | null;
  priceUpdatedAt: Date | string | null;
};

export type FleetHoldingPrice = {
  lastPrice: number | null;
  lastPriceNative: number | null;
  marketValue: number | null;
  unrealizedPnl: number | null;
  unrealizedPct: number | null;
  /** Stamp passed to feed status. Same value the row used before formatting. */
  priceStamp: Date | string | null;
  /** Fleet row `priceUpdatedAt` (ISO when the stamp is a Date). */
  priceUpdatedAt: string | null;
};

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function fleetPriceUpdatedAtIso(stamp: Date | string | null): string | null {
  if (stamp instanceof Date) return stamp.toISOString();
  if (stamp != null) return String(stamp);
  return null;
}

/**
 * Mark and badge stamp for one fleet row.
 * A demo user's row may follow a newer shared cache quote. Every other row
 * keeps the stored holding fields.
 */
export function resolveFleetHoldingPrice<T extends FleetDemoCacheRow>(input: {
  demoUserIds: ReadonlySet<string>;
  statementQuote: boolean;
  priceUnavailable: boolean;
  quantity: number;
  row: FleetHoldingPriceSource;
  instrument: {
    assetClass: string;
    pricingTicker: string | null;
  } | null;
  cacheByKey: ReadonlyMap<string, T>;
}): FleetHoldingPrice {
  const r = input.row;
  let lastPrice = num(r.lastPrice);
  let lastPriceNative = num(r.lastPriceNative);
  let marketValue = num(r.marketValue);
  let unrealizedPnl = num(r.unrealizedPnl);
  let unrealizedPct = num(r.unrealizedPct);
  let priceStamp: Date | string | null = r.priceUpdatedAt;
  // Demo books skip the price cron. A newer shared cache row keeps the
  // badge (and, when the quote is 1:1 in the holding currency, the mark)
  // off "Veraltet" without a vendor fetch. Real books never enter here.
  if (
    input.demoUserIds.has(r.userId) &&
    !input.statementQuote &&
    !input.priceUnavailable
  ) {
    const cached = resolveHoldingPriceCache(
      input.cacheByKey,
      {
        symbol: r.symbol,
        assetClass: r.assetClass,
        pricingTicker: input.instrument?.pricingTicker ?? null,
      },
      input.instrument
        ? {
            assetClass: input.instrument.assetClass,
            pricingTicker: input.instrument.pricingTicker,
          }
        : null,
    );
    if (cached) {
      const resolved = resolveHoldingPriceFreshness({
        isDemo: true,
        holding: {
          assetClass: String(r.assetClass),
          currency: String(r.currency ?? "EUR"),
          quantity: input.quantity,
          avgCost: num(r.avgCost),
          costBasisBase: num(r.costBasisBase),
          lastPrice,
          lastPriceNative,
          marketValue,
          priceUpdatedAt: priceStamp,
        },
        cache: {
          fetchedAt:
            cached.fetchedAt instanceof Date
              ? cached.fetchedAt
              : cached.fetchedAt != null
                ? String(cached.fetchedAt)
                : null,
          price: num(cached.price),
          currency: cached.currency == null ? null : String(cached.currency),
          source: cached.source == null ? null : String(cached.source),
          assetClass: String(cached.assetClass),
        },
      });
      if (resolved.fromCache) {
        priceStamp = resolved.priceUpdatedAt;
        if (resolved.priceApplied) {
          lastPrice = resolved.lastPrice;
          lastPriceNative = resolved.lastPriceNative;
          marketValue = resolved.marketValue;
          unrealizedPnl = resolved.unrealizedPnl;
          unrealizedPct = resolved.unrealizedPct;
        }
      }
    }
  }

  return {
    lastPrice,
    lastPriceNative,
    marketValue,
    unrealizedPnl,
    unrealizedPct,
    priceStamp,
    priceUpdatedAt: fleetPriceUpdatedAtIso(priceStamp),
  };
}
