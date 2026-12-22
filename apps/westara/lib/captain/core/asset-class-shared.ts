/** Client-safe asset class labels and form options. */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import type { AssetClass } from "@/lib/captain/core/types";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** Postgres enum + API value for Bitcoin (CoinGecko). */
export const BITCOIN_ASSET_CLASS: AssetClass = "bitcoin";

/**
 * Display labels for asset-class slugs.
 * us_equity / eu_equity mean **listing market** (pricing path), not company HQ.
 * e.g. Amazon bought on Frankfurt with an EU feed → Europe-listed.
 */
const ASSET_CLASS_LABELS: Record<AssetClass, string> = {
  bitcoin: "Bitcoin",
  us_equity: "US-listed",
  eu_equity: "Europe-listed", // DE UI: US-gelistet / Europa-gelistet via i18n
  etf: "ETF",
  cash: "Cash",
  other: "Other",
};

/** @deprecated Pre-0031 DB rows — normalize at API boundaries. */
const LEGACY_BITCOIN_ASSET_CLASS = "crypto";

export function normalizeAssetClass(assetClass: string): AssetClass | string {
  if (assetClass === LEGACY_BITCOIN_ASSET_CLASS) return BITCOIN_ASSET_CLASS;
  return assetClass;
}

export function assetClassLabel(assetClass: string): string {
  const normalized = normalizeAssetClass(assetClass);
  const key = normalized as AssetClass;
  return ASSET_CLASS_LABELS[key] ?? String(normalized).replace(/_/g, " ");
}

export function isBitcoinAssetClass(assetClass: string): boolean {
  return (
    assetClass === BITCOIN_ASSET_CLASS ||
    assetClass === LEGACY_BITCOIN_ASSET_CLASS
  );
}

/** Asset classes users pick in forms — Bitcoin is inferred from the BTC symbol. */
export const SELECTABLE_ASSET_CLASS_OPTIONS: {
  value: AssetClass;
  label: string;
}[] = [
  { value: "us_equity", label: ASSET_CLASS_LABELS.us_equity },
  { value: "eu_equity", label: ASSET_CLASS_LABELS.eu_equity },
  { value: "etf", label: ASSET_CLASS_LABELS.etf },
  { value: "cash", label: ASSET_CLASS_LABELS.cash },
  { value: "other", label: ASSET_CLASS_LABELS.other },
];

/**
 * Equities-only class filter (Fleet + Radar).
 * Cash and Bitcoin use dedicated fleet segments — not these chips.
 */
export const FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS = [
  { value: "all", label: "All equities" },
  ...SELECTABLE_ASSET_CLASS_OPTIONS.filter((option) => option.value !== "cash"),
] as const;

export type FleetEquityAssetClassFilter =
  (typeof FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS)[number]["value"];

/** Radar scan shares the equities-only class filter with Fleet. */
export const RADAR_ASSET_CLASS_OPTIONS =
  FLEET_EQUITY_ASSET_CLASS_FILTER_OPTIONS;

export function resolveDefaultAssetClassForSymbol(
  symbol: string,
  accountType?: string | null,
): AssetClass {
  const normalized = symbol.trim().toUpperCase();
  if (isBtcSymbol(normalized) || isXbtForkSymbol(normalized)) {
    return BITCOIN_ASSET_CLASS;
  }
  if (accountType === "bank_cash") return "cash";
  // Cards are never cash and never equity: neutral non-investable class.
  if (accountType === "credit_card") return "other";
  if (
    accountType === "btc_exchange" ||
    accountType === "btc_wallet" ||
    accountType === "crypto_exchange" ||
    accountType === "crypto_wallet"
  ) {
    return BITCOIN_ASSET_CLASS;
  }
  return "us_equity";
}
