/** Sleeve day P&L for Fleet Equities / BTC chrome — same engine as Übersicht. */

import {
  estimateMoverContribution,
  resolveBridgeDayChange,
} from "@/lib/captain/bridge/bridge-shared";
import {
  type PriceInstrumentRef,
  priceFeedCacheKey,
  resolveHoldingPriceCache,
} from "@/lib/captain/pricing/price-lookup-shared";
import { sharedDayChangePct } from "@/lib/captain/pricing/shared-price-guard-shared";

export type SleeveDayChange = {
  dayChange: number;
  dayChangePct: number;
};

export type SleeveDayChangeRow = {
  marketValue: number | null;
  dayChangePct: number | null;
};

function isFiniteMark(value: number | null): value is number {
  return value != null && Number.isFinite(value);
}

/**
 * Mark-to-market day total for a visible sleeve (equities or BTC).
 *
 * Uses the same contribution math as Bridge / the bar (`MV × r / (100 + r)`
 * and % vs prior sleeve value). Missing marks contribute 0 € and stay in the
 * denominator so the % is the sleeve, not the marked-only book.
 *
 * Returns null when no visible row has a finite mark — omit the chrome line
 * rather than printing a fake flat day.
 */
export function computeSleeveDayChange(
  rows: readonly SleeveDayChangeRow[],
): SleeveDayChange | null {
  const tradable = rows.filter((row) => (row.marketValue ?? 0) > 0);
  const hasMark = tradable.some((row) => isFiniteMark(row.dayChangePct));
  if (!hasMark) return null;

  const sleeveMarketValue = tradable.reduce(
    (sum, row) => sum + (row.marketValue ?? 0),
    0,
  );

  return resolveBridgeDayChange({
    movers: tradable.map((row) => ({
      marketValue: row.marketValue ?? 0,
      changePct: isFiniteMark(row.dayChangePct) ? row.dayChangePct : 0,
    })),
    totalAum: sleeveMarketValue,
  });
}

export type FleetDayChangeCacheRow = {
  symbol: string;
  assetClass: string;
  changePct: unknown;
  fetchedAt: unknown;
};

/**
 * Fresh shared `change_pct` keyed by the cache symbol, not the book nickname.
 * A stale or pre-trust row is left out. Storing it as null would count as a
 * hit and hide the listing ticker (AMZN blocks AMZ.DE).
 */
export function buildFleetDayChangeBySymbol(
  rows: readonly FleetDayChangeCacheRow[],
  nowMs?: number,
): Map<string, number> {
  const map = new Map<string, number>();
  for (const row of rows) {
    const pct = sharedDayChangePct(row, nowMs);
    if (pct == null) continue;
    map.set(priceFeedCacheKey(row.symbol, row.assetClass), pct);
  }
  return map;
}

/** The vendor's trade time (ISO) for the same rows, under the same keys. */
export function buildFleetMarketTimeBySymbol(
  rows: readonly (FleetDayChangeCacheRow & { marketTime: Date | null })[],
  nowMs?: number,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    if (!row.marketTime || sharedDayChangePct(row, nowMs) == null) continue;
    map.set(
      priceFeedCacheKey(row.symbol, row.assetClass),
      row.marketTime.toISOString(),
    );
  }
  return map;
}

/**
 * Day % for one holding. A different Price listing is the only row read —
 * the book symbol may be another company, or a stale null that would hide
 * the fresh mark.
 */
export function fleetHoldingDayChangePct(
  map: ReadonlyMap<string, number>,
  holding: PriceInstrumentRef,
  listing?: { assetClass?: string; pricingTicker?: string | null } | null,
): number | null {
  return resolveHoldingPriceCache(map, holding, listing) ?? null;
}

/** Day % and trade time from the one row that prices this holding. */
export function fleetHoldingDayMark(
  marks: {
    dayChangeBySymbol: ReadonlyMap<string, number>;
    marketTimeBySymbol: ReadonlyMap<string, string>;
  },
  /** A statement fund has a report value, no day. */
  statementQuote: boolean,
  row: { symbol: string; assetClass: string },
  instrument:
    | { assetClass?: string; pricingTicker?: string | null }
    | null
    | undefined,
): { dayChangePct: number | null; marketTime: string | null } {
  if (statementQuote) return { dayChangePct: null, marketTime: null };
  const holding = {
    symbol: row.symbol,
    assetClass: row.assetClass,
    pricingTicker: instrument?.pricingTicker ?? null,
  };
  const listing = instrument
    ? {
        assetClass: instrument.assetClass,
        pricingTicker: instrument.pricingTicker,
      }
    : null;
  return {
    dayChangePct: fleetHoldingDayChangePct(
      marks.dayChangeBySymbol,
      holding,
      listing,
    ),
    marketTime:
      resolveHoldingPriceCache(marks.marketTimeBySymbol, holding, listing) ??
      null,
  };
}

/**
 * One holding's base-currency day P&L. Null when the row has no mark
 * (do not render a fake €0). Flat marks return 0.
 */
export function estimateSleeveRowDayChange(
  row: SleeveDayChangeRow,
): number | null {
  if (!isFiniteMark(row.dayChangePct)) return null;
  if ((row.marketValue ?? 0) <= 0) return 0;
  return estimateMoverContribution({
    marketValue: row.marketValue ?? 0,
    changePct: row.dayChangePct,
  });
}
