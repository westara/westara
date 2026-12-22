/**
 * Session-scoped cache for watchlist deep-scan (War Room) results.
 * Avoids re-spending stock_intelligence credits on every open within TTL.
 * Falls back to in-memory storage when sessionStorage is unavailable (SSR/tests).
 */

import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";

export const WATCHLIST_STOCK_SCAN_CACHE_KEY =
  "captain.watchlist.stock-scan.v1" as const;

/** Default 60 minutes — same order of magnitude as bar/fleet freshness windows. */
export const WATCHLIST_STOCK_SCAN_TTL_MS = 60 * 60 * 1000;

export type WatchlistStockScanCacheEntry = {
  result: StockIntelligenceResult;
  scannedAt: string;
};

type CacheBlob = Record<string, WatchlistStockScanCacheEntry>;

/** In-memory fallback for SSR, private mode, and unit tests. */
let memoryBlob: CacheBlob = {};

function canUseSessionStorage(): boolean {
  try {
    return (
      typeof window !== "undefined" &&
      typeof sessionStorage !== "undefined" &&
      typeof sessionStorage.getItem === "function"
    );
  } catch {
    return false;
  }
}

function normalizeSymbol(symbol: string): string {
  return symbol.trim().toUpperCase();
}

function readBlob(): CacheBlob {
  if (canUseSessionStorage()) {
    try {
      const raw = sessionStorage.getItem(WATCHLIST_STOCK_SCAN_CACHE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as CacheBlob;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return { ...memoryBlob };
    }
  }
  return { ...memoryBlob };
}

function writeBlob(blob: CacheBlob): void {
  memoryBlob = { ...blob };
  if (!canUseSessionStorage()) return;
  try {
    sessionStorage.setItem(
      WATCHLIST_STOCK_SCAN_CACHE_KEY,
      JSON.stringify(blob),
    );
  } catch {
    // quota / private mode — memory still holds the blob
  }
}

export function isWatchlistStockScanFresh(
  entry: WatchlistStockScanCacheEntry | null | undefined,
  now = Date.now(),
  ttlMs = WATCHLIST_STOCK_SCAN_TTL_MS,
): boolean {
  if (!entry?.scannedAt) return false;
  const ts = Date.parse(entry.scannedAt);
  if (!Number.isFinite(ts)) return false;
  return now - ts <= ttlMs;
}

export function readWatchlistStockScanCache(
  symbol: string,
  now = Date.now(),
  ttlMs = WATCHLIST_STOCK_SCAN_TTL_MS,
): WatchlistStockScanCacheEntry | null {
  const key = normalizeSymbol(symbol);
  if (!key) return null;
  const entry = readBlob()[key];
  if (!entry) return null;
  if (!isWatchlistStockScanFresh(entry, now, ttlMs)) return null;
  return entry;
}

export function writeWatchlistStockScanCache(
  result: StockIntelligenceResult,
  scannedAt = new Date().toISOString(),
): WatchlistStockScanCacheEntry {
  const key = normalizeSymbol(result.symbol);
  const entry: WatchlistStockScanCacheEntry = {
    result: { ...result, symbol: key || result.symbol },
    scannedAt,
  };
  if (!key) return entry;
  const blob = readBlob();
  blob[key] = entry;
  writeBlob(blob);
  return entry;
}

export function clearWatchlistStockScanCache(symbol?: string): void {
  if (!symbol) {
    memoryBlob = {};
    if (canUseSessionStorage()) {
      try {
        sessionStorage.removeItem(WATCHLIST_STOCK_SCAN_CACHE_KEY);
      } catch {
        // ignore
      }
    }
    return;
  }
  const key = normalizeSymbol(symbol);
  const blob = readBlob();
  delete blob[key];
  writeBlob(blob);
}

/** Map of symbol → scannedAt for row “scanned …” hints. */
export function listFreshWatchlistStockScanTimestamps(
  now = Date.now(),
  ttlMs = WATCHLIST_STOCK_SCAN_TTL_MS,
): Record<string, string> {
  const blob = readBlob();
  const out: Record<string, string> = {};
  for (const [symbol, entry] of Object.entries(blob)) {
    if (isWatchlistStockScanFresh(entry, now, ttlMs)) {
      out[symbol] = entry.scannedAt;
    }
  }
  return out;
}
