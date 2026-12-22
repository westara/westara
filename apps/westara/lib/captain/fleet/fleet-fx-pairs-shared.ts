/** Active live FX pairs for Fleet chrome (section whisper, H1, expanded AUM). */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import {
  FLEET_BITCOIN_BTC_TITLE,
  FLEET_BITCOIN_XBT_TITLE,
} from "@/lib/captain/fleet/fleet-shared";
import {
  formatFxRatePair,
  isNonBaseFleetCurrency,
  normalizeFleetCurrency,
} from "@/lib/captain/fleet/market-value-fx-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** Inline chrome shows every active pair. The line wraps. */
export const FLEET_FX_PAIR_VISIBLE_CAP = Number.POSITIVE_INFINITY;

export type FleetFxPairKind = "btc" | "xbt" | "fiat";

export type FleetActiveFxPair = {
  /** Native unit: "Bitcoin BTC", "Bitcoin XBT", or ISO fiat (USD, CAD, …). */
  native: string;
  /** Base units per 1 native (BTC last price in base, or live FX). */
  rate: number;
  kind: FleetFxPairKind;
  /** Portfolio-base market value — ranks / caps the list. */
  marketValue: number;
};

export type FleetFxPairSource = {
  symbol: string;
  assetClass: string;
  currency: string;
  fxRate?: number | null;
  lastPrice?: number | null;
  lastPriceNative?: number | null;
  quantity: number;
  marketValue?: number | null;
};

export type FleetActiveFxPairs = {
  /** Ranked: BTC first, then market value descending. */
  pairs: FleetActiveFxPair[];
  visible: FleetActiveFxPair[];
  overflowCount: number;
};

function positiveFinite(value: number | null | undefined): number | null {
  if (value == null || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function rowMarketValue(row: FleetFxPairSource): number {
  return positiveFinite(row.marketValue) ?? 0;
}

/** CoinGecko quotes BTC in portfolio base — last price is the FX. */
export function resolveBtcBaseRate(row: FleetFxPairSource): number | null {
  const lastPrice = positiveFinite(row.lastPrice);
  if (lastPrice != null) return lastPrice;
  const lastNative = positiveFinite(row.lastPriceNative);
  if (lastNative != null) return lastNative;
  const qty = positiveFinite(row.quantity);
  const marketValue = positiveFinite(row.marketValue);
  if (qty == null || marketValue == null) return null;
  return marketValue / qty;
}

export function presentActiveFxPairs(
  pairs: FleetActiveFxPair[],
  cap = FLEET_FX_PAIR_VISIBLE_CAP,
): { visible: FleetActiveFxPair[]; overflowCount: number } {
  if (!Number.isFinite(cap)) {
    return { visible: pairs, overflowCount: 0 };
  }
  const limit = Math.max(0, Math.floor(cap));
  return {
    visible: pairs.slice(0, limit),
    overflowCount: Math.max(0, pairs.length - limit),
  };
}

export function rankActiveFxPairs(
  pairs: FleetActiveFxPair[],
): FleetActiveFxPair[] {
  return [...pairs].sort((left, right) => {
    const rank = (kind: FleetFxPairKind) =>
      kind === "btc" ? 0 : kind === "xbt" ? 1 : 2;
    const byKind = rank(left.kind) - rank(right.kind);
    if (byKind !== 0) return byKind;
    return right.marketValue - left.marketValue;
  });
}

export function collectActiveFxPairs(
  rows: readonly FleetFxPairSource[],
  baseCurrency: string,
  cap = FLEET_FX_PAIR_VISIBLE_CAP,
): FleetActiveFxPairs {
  const base = normalizeFleetCurrency(baseCurrency);
  let btcRate: number | null = null;
  let btcTotal = 0;
  let btcMarkWeight = 0;
  let xbtRate: number | null = null;
  let xbtTotal = 0;
  let xbtMarkWeight = 0;
  const fiatByNative = new Map<
    string,
    { pair: FleetActiveFxPair; markWeight: number }
  >();

  for (const row of rows) {
    if (isBtcSymbol(row.symbol)) {
      const rate = resolveBtcBaseRate(row);
      if (rate == null) continue;
      const marketValue = rowMarketValue(row);
      btcTotal += marketValue;
      if (btcRate == null || marketValue > btcMarkWeight) {
        btcRate = rate;
        btcMarkWeight = marketValue;
      }
      continue;
    }

    if (isXbtForkSymbol(row.symbol)) {
      const rate = resolveBtcBaseRate(row);
      if (rate == null) continue;
      const marketValue = rowMarketValue(row);
      xbtTotal += marketValue;
      if (xbtRate == null || marketValue > xbtMarkWeight) {
        xbtRate = rate;
        xbtMarkWeight = marketValue;
      }
      continue;
    }

    if (!isNonBaseFleetCurrency(row.currency, base)) continue;
    const rate = positiveFinite(row.fxRate);
    if (rate == null) continue;
    const native = normalizeFleetCurrency(row.currency, base);
    const marketValue = rowMarketValue(row);
    const existing = fiatByNative.get(native);
    if (!existing) {
      fiatByNative.set(native, {
        pair: { native, rate, kind: "fiat", marketValue },
        markWeight: marketValue,
      });
      continue;
    }
    const nextRate =
      marketValue > existing.markWeight ? rate : existing.pair.rate;
    fiatByNative.set(native, {
      pair: {
        ...existing.pair,
        rate: nextRate,
        marketValue: existing.pair.marketValue + marketValue,
      },
      markWeight:
        marketValue > existing.markWeight ? marketValue : existing.markWeight,
    });
  }

  const btcPair: FleetActiveFxPair | null =
    btcRate == null
      ? null
      : {
          native: FLEET_BITCOIN_BTC_TITLE,
          rate: btcRate,
          kind: "btc",
          marketValue: btcTotal,
        };
  const xbtPair: FleetActiveFxPair | null =
    xbtRate == null
      ? null
      : {
          native: FLEET_BITCOIN_XBT_TITLE,
          rate: xbtRate,
          kind: "xbt",
          marketValue: xbtTotal,
        };
  const pairs = rankActiveFxPairs([
    ...(btcPair ? [btcPair] : []),
    ...(xbtPair ? [xbtPair] : []),
    ...[...fiatByNative.values()].map((entry) => entry.pair),
  ]);
  const presented = presentActiveFxPairs(pairs, cap);
  return { pairs, ...presented };
}

export function formatActiveFxPairParts(
  pair: FleetActiveFxPair,
  baseCurrency: string,
  formatLocale: string,
): { native: string; base: string; rateLabel: string } {
  const parts = formatFxRatePair(
    pair.native,
    baseCurrency,
    pair.rate,
    formatLocale,
  );
  // Coin names are captain-facing titles, not ISO codes: keep their casing.
  return pair.kind === "fiat" ? parts : { ...parts, native: pair.native };
}

export function joinFxMetaLine(
  lines: string[],
  overflowLabel: string | null = null,
): string {
  const parts = overflowLabel ? [...lines, overflowLabel] : lines;
  return parts.join(" · ");
}
