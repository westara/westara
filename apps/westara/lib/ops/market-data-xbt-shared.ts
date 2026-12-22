/**
 * Ops view of the Bitcoin XBT daily reference. Client-safe. No fetch and no DB.
 * The mark is the xbt.live daily reference in EUR. The live print is not a mark.
 */

import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

export type OpsXbtReferenceStatus = {
  /** False when the cache read itself failed. */
  readOk: boolean;
  /** True only for an xbt.live row stored in EUR. */
  cachePresent: boolean;
  source: string | null;
  currency: string | null;
  priceEur: number | null;
  fetchedAt: string | null;
  ageMinutes: number | null;
  /** Latest stored reference day. Not the live print. */
  referenceDate: string | null;
  /** Captains with a BTCB2 or BIP110 row. No ids. */
  bookCount: number;
};

export const EMPTY_OPS_XBT_REFERENCE: OpsXbtReferenceStatus = {
  readOk: false,
  cachePresent: false,
  source: null,
  currency: null,
  priceEur: null,
  fetchedAt: null,
  ageMinutes: null,
  referenceDate: null,
  bookCount: 0,
};

export type OpsXbtReferenceProbe = {
  generatedAt: string;
  /** The daily reference parsed. FX can still be missing. */
  ok: boolean;
  referenceDate: string | null;
  priceUsd: number | null;
  method: string | null;
  /** Live print in USD. Not the mark. */
  livePrintUsd: number | null;
  fxOk: boolean;
  priceEur: number | null;
  detail: string;
  latencyMs: number;
};

export function opsXbtReferenceNote(status: OpsXbtReferenceStatus): string {
  if (!status.readOk) return "Could not read the XBT reference cache.";
  if (status.source && status.source !== "xbt.live") {
    return `Cache source is ${status.source}. The mark must come from xbt.live.`;
  }
  if (
    status.currency &&
    status.currency !== "EUR" &&
    status.source === "xbt.live"
  ) {
    return "The cached mark is not in EUR, so it is not shown as the reference.";
  }
  if (status.bookCount > 0 && !status.cachePresent) {
    return "A book holds BTCB2 and the xbt.live row is missing. The cron skips the write when the daily reference or USD→EUR is missing.";
  }
  if (!status.cachePresent) {
    return "No BTCB2 book, so the price cron does not ask xbt.live.";
  }
  return "The mark is the daily reference in EUR. The live print is not this number.";
}

export function describeOpsXbtProbe(input: {
  referenceDate: string | null;
  priceUsd: number | null;
  fxOk: boolean;
}): string {
  if (!input.referenceDate || input.priceUsd == null) {
    return "xbt.live returned no daily reference.";
  }
  if (!input.fxOk) {
    return `Daily reference ${input.referenceDate}. USD→EUR is missing, so the cron skips the write. The USD rate is not the mark.`;
  }
  return `Daily reference ${input.referenceDate}. The live print is not the mark.`;
}

/** Names xbt.live on a price-cron row when BTCB2 failed that run. */
export function opsPriceCronXbtNote(failedSymbols: unknown): string | null {
  if (!Array.isArray(failedSymbols)) return null;
  for (const item of failedSymbols) {
    if (typeof item !== "string") continue;
    const cut = item.lastIndexOf(":");
    const symbol = cut > 0 ? item.slice(0, cut) : item;
    if (isXbtForkSymbol(symbol)) return "xbt.live";
  }
  return null;
}
