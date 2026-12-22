/** Client-safe watchlist list filter / sort / scan-age helpers. */

import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { WATCHLIST_SHORTLIST_MAX } from "@/lib/captain/radar/watchlist-shortlist-shared";

/** Briefing younger than this is “fresh”. */
export const WATCHLIST_SCAN_FRESH_MS = 24 * 60 * 60 * 1000;
/** Briefing older than this is “stale” and should be re-scanned. */
export const WATCHLIST_SCAN_STALE_MS = 7 * 24 * 60 * 60 * 1000;

export type WatchlistScanAge = "none" | "fresh" | "aging" | "stale";

export type WatchlistListFilter = "all" | "unscanned" | "stale" | "strong_mom";

export type WatchlistListSort = "symbol" | "momentum" | "scan_age";

export function watchlistScanAge(
  lastDeepScanAt: string | null | undefined,
  now = Date.now(),
): WatchlistScanAge {
  if (!lastDeepScanAt) return "none";
  const ts = Date.parse(lastDeepScanAt);
  if (!Number.isFinite(ts)) return "none";
  const age = Math.max(0, now - ts);
  if (age <= WATCHLIST_SCAN_FRESH_MS) return "fresh";
  if (age <= WATCHLIST_SCAN_STALE_MS) return "aging";
  return "stale";
}

export function filterWatchlistRows(
  rows: readonly WatchlistRow[],
  filter: WatchlistListFilter,
  now = Date.now(),
): WatchlistRow[] {
  if (filter === "all") return [...rows];
  return rows.filter((row) => {
    const age = watchlistScanAge(row.lastDeepScanAt, now);
    if (filter === "unscanned") return age === "none";
    if (filter === "stale") return age === "stale" || age === "aging";
    if (filter === "strong_mom") return row.momentumSignal === "strong";
    return true;
  });
}

export function sortWatchlistRows(
  rows: readonly WatchlistRow[],
  sort: WatchlistListSort,
): WatchlistRow[] {
  const next = [...rows];
  if (sort === "symbol") {
    next.sort((a, b) => a.symbol.localeCompare(b.symbol));
    return next;
  }
  if (sort === "momentum") {
    next.sort((a, b) => {
      const as = a.momentumScore;
      const bs = b.momentumScore;
      if (as == null && bs == null) return a.symbol.localeCompare(b.symbol);
      if (as == null) return 1;
      if (bs == null) return -1;
      return bs - as;
    });
    return next;
  }
  // scan_age: never scanned first, then oldest scan first
  next.sort((a, b) => {
    const at = a.lastDeepScanAt ? Date.parse(a.lastDeepScanAt) : NaN;
    const bt = b.lastDeepScanAt ? Date.parse(b.lastDeepScanAt) : NaN;
    const aNone = !Number.isFinite(at);
    const bNone = !Number.isFinite(bt);
    if (aNone && bNone) return a.symbol.localeCompare(b.symbol);
    if (aNone) return -1;
    if (bNone) return 1;
    // older first (more urgent to refresh)
    if (at !== bt) return at - bt;
    return a.symbol.localeCompare(b.symbol);
  });
  return next;
}

export function presentWatchlistRows(
  rows: readonly WatchlistRow[],
  options: {
    filter?: WatchlistListFilter;
    sort?: WatchlistListSort;
    now?: number;
  } = {},
): WatchlistRow[] {
  const now = options.now ?? Date.now();
  const filtered = filterWatchlistRows(rows, options.filter ?? "all", now);
  return sortWatchlistRows(filtered, options.sort ?? "symbol");
}

export function watchlistFilterCounts(
  rows: readonly WatchlistRow[],
  now = Date.now(),
): Record<WatchlistListFilter, number> {
  return {
    all: rows.length,
    unscanned: rows.filter(
      (r) => watchlistScanAge(r.lastDeepScanAt, now) === "none",
    ).length,
    stale: rows.filter((r) => {
      const age = watchlistScanAge(r.lastDeepScanAt, now);
      return age === "stale" || age === "aging";
    }).length,
    strong_mom: rows.filter((r) => r.momentumSignal === "strong").length,
  };
}

/**
 * Pick up to `max` symbols for a batch pulse/deep run.
 * Prefers scan_age order (never scanned / oldest first).
 */
export function pickWatchlistBatchSymbols(
  rows: readonly WatchlistRow[],
  options: {
    filter?: WatchlistListFilter;
    max?: number;
    now?: number;
  } = {},
): string[] {
  const max = options.max ?? WATCHLIST_SHORTLIST_MAX;
  const now = options.now ?? Date.now();
  const ordered = presentWatchlistRows(rows, {
    filter: options.filter ?? "unscanned",
    sort: "scan_age",
    now,
  });
  return ordered.slice(0, Math.max(0, max)).map((r) => r.symbol.toUpperCase());
}

/** Cap selection to shortlist max while preserving order. */
export function selectVisibleForShortlist(
  visibleRows: readonly WatchlistRow[],
  max = WATCHLIST_SHORTLIST_MAX,
): string[] {
  return visibleRows
    .slice(0, Math.max(0, max))
    .map((r) => r.symbol.toUpperCase());
}

/**
 * Merge pulse/deep scan results into list rows so age chips, verdicts, and
 * filter counts update before the next server refresh lands.
 */
export function applyScanResultsToWatchlistRows(
  rows: readonly WatchlistRow[],
  results: readonly StockIntelligenceResult[],
  scannedAt: string,
): WatchlistRow[] {
  if (results.length === 0) return [...rows];
  const bySymbol = new Map(
    results.map((r) => [r.symbol.trim().toUpperCase(), r] as const),
  );
  return rows.map((row) => {
    const result = bySymbol.get(row.symbol.toUpperCase());
    if (!result) return row;
    return {
      ...row,
      lastDeepScanAt: scannedAt,
      lastVerdict: result.verdict,
      lastHeadline: result.headline,
      lastScanResult: result,
    };
  });
}
