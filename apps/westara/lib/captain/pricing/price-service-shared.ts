import "server-only";

import type { CronFanOutSummary } from "@/lib/cron/cron-fan-out-shared";
import type { assetClassEnum } from "@/lib/db/domain-schema";

export type AssetClass = (typeof assetClassEnum.enumValues)[number];

export const AV_DELAY_MS = 12_000;

export const STOCK_ASSET_CLASSES = new Set<AssetClass>([
  "us_equity",
  "eu_equity",
  "etf",
]);

export type PriceRefreshResult = {
  userId: string;
  symbolsRequested: number;
  symbolsFetched: number;
  symbolsCached: number;
  symbolsFailed: number;
  holdingsUpdated: number;
  totalAum: number;
  dayChange: number;
  dayChangePct: number;
  btcWeightPct: number;
  fetchedAt: string;
  errors: string[];
};

export type FleetPriceRefreshResponse = {
  ok: boolean;
  mode: "user" | "cron";
  results: PriceRefreshResult[];
  message: string;
  /** Present when cron skipped a full refresh (off-hours fresh cache). */
  skipped?: boolean;
  skipReason?: string;
  fanOut?: CronFanOutSummary;
  cacheMs?: number;
  applyMs?: number;
};

/**
 * Prefixed on per-tenant apply failures so cron metadata can count `usersFailed`
 * without comparing error-array lengths across rows.
 */
export const PRICE_REFRESH_USER_APPLY_ERROR_PREFIX = "user_apply:";

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function dec(value: number, scale = 6): string {
  return value.toFixed(scale);
}

export function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date());
}

export type SymbolKey = {
  symbol: string;
  assetClass: AssetClass;
};

export function symbolKey({ symbol, assetClass }: SymbolKey) {
  return `${symbol}:${assetClass}`;
}
