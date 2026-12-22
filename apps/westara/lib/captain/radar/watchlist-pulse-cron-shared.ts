/** Client-safe watchlist daily pulse cron selection (caps + priority). */

import {
  WATCHLIST_SCAN_STALE_MS,
  watchlistScanAge,
} from "@/lib/captain/radar/watchlist-list-shared";
import { WATCHLIST_SHORTLIST_MAX } from "@/lib/captain/radar/watchlist-shortlist-shared";

/** Per-user pulse batch size (matches shortlist). */
export const WATCHLIST_PULSE_CRON_MAX_PER_USER = WATCHLIST_SHORTLIST_MAX;
/** Hard cap on tenants processed in one cron run. */
export const WATCHLIST_PULSE_CRON_MAX_USERS = 25;
/** Hard cap on total symbols pulsed per run (credit + latency). */
export const WATCHLIST_PULSE_CRON_MAX_SYMBOLS = 50;

export type WatchlistPulseCandidate = {
  userId: string;
  symbol: string;
  /** ISO timestamp of last pulse/deep scan, or null if never scanned. */
  scannedAt: string | null;
};

export type WatchlistPulseBatch = {
  userId: string;
  symbols: string[];
};

/** True when a daily L1 pulse is warranted (never scanned or stale >7d). */
export function needsWatchlistPulse(
  scannedAt: string | null | undefined,
  now = Date.now(),
): boolean {
  const age = watchlistScanAge(scannedAt, now);
  return age === "none" || age === "stale";
}

/**
 * Group candidates into per-user pulse batches.
 * Priority within a user: never scanned first, then oldest scan.
 * Caps: per-user, users, and global symbol count.
 */
export function planWatchlistPulseCronBatches(
  candidates: readonly WatchlistPulseCandidate[],
  options: {
    maxPerUser?: number;
    maxUsers?: number;
    maxSymbols?: number;
    now?: number;
  } = {},
): WatchlistPulseBatch[] {
  const maxPerUser = options.maxPerUser ?? WATCHLIST_PULSE_CRON_MAX_PER_USER;
  const maxUsers = options.maxUsers ?? WATCHLIST_PULSE_CRON_MAX_USERS;
  const maxSymbols = options.maxSymbols ?? WATCHLIST_PULSE_CRON_MAX_SYMBOLS;
  const now = options.now ?? Date.now();

  const due = candidates.filter((c) => needsWatchlistPulse(c.scannedAt, now));
  if (due.length === 0 || maxPerUser <= 0 || maxUsers <= 0 || maxSymbols <= 0) {
    return [];
  }

  const byUser = new Map<string, WatchlistPulseCandidate[]>();
  for (const c of due) {
    const key = c.userId;
    const list = byUser.get(key);
    if (list) list.push(c);
    else byUser.set(key, [c]);
  }

  const userIds = [...byUser.keys()].sort((a, b) => a.localeCompare(b));
  const batches: WatchlistPulseBatch[] = [];
  let symbolsLeft = maxSymbols;

  for (const userId of userIds) {
    if (batches.length >= maxUsers || symbolsLeft <= 0) break;
    const rows = byUser.get(userId) ?? [];
    rows.sort((a, b) => {
      const aTs = a.scannedAt ? Date.parse(a.scannedAt) : Number.NaN;
      const bTs = b.scannedAt ? Date.parse(b.scannedAt) : Number.NaN;
      const aNone = !Number.isFinite(aTs);
      const bNone = !Number.isFinite(bTs);
      if (aNone && bNone) return a.symbol.localeCompare(b.symbol);
      if (aNone) return -1;
      if (bNone) return 1;
      if (aTs !== bTs) return aTs - bTs;
      return a.symbol.localeCompare(b.symbol);
    });

    const take = Math.min(maxPerUser, symbolsLeft, rows.length);
    const symbols = rows.slice(0, take).map((r) => r.symbol.toUpperCase());
    if (symbols.length === 0) continue;
    batches.push({ userId, symbols });
    symbolsLeft -= symbols.length;
  }

  return batches;
}

export { WATCHLIST_SCAN_STALE_MS };
