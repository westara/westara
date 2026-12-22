/**
 * Portfolio price mark freshness. Client-safe (no server-only imports).
 *
 * Live / badge and ops "fresh" stay at age <= PRICE_REFRESH_CRON_MS (30 min),
 * matching Vercel cron GET /api/prices/refresh. Off-hours may skip the whole
 * job when marks are still fresh — see price-refresh-schedule-shared.ts.
 * Bitcoin shares the equities Live window so a successful cron mark stays
 * live for the full 30 minutes.
 *
 * The per-symbol skip inside a refresh run is shorter
 * ({@link PRICE_REFRESH_SKIP_TTL_MS}). A row written late in one tick
 * (for example :00:40) is still under 30 min when the next tick checks it
 * (for example :30:10). Skipping on the Live band leaves that mark until the
 * tick after, past the daytime stale line.
 */

import { priceCacheHealthStaleMinutes } from "./price-refresh-schedule-shared";

/** Vercel cron tick interval for fleet price refresh (market-hours target). */
export const PRICE_REFRESH_CRON_MS = 30 * 60 * 1000;

/**
 * Cron/refresh skip window: one tick minus 5 min. A mark written in the
 * first minutes of a run is due again on the next tick. Not the Live band.
 */
export const PRICE_REFRESH_SKIP_TTL_MS = PRICE_REFRESH_CRON_MS - 5 * 60 * 1000;

/** Equities / ETFs — Live and ops-fresh while age is within this. */
export const STOCK_PRICE_TTL_MS = PRICE_REFRESH_CRON_MS;

/**
 * Bitcoin — same Live window as equities so a cron mark stays live for the
 * full 30 minutes. (Previously 60s, which forced permanent needs-feed chrome
 * between cron ticks.)
 */
export const CRYPTO_PRICE_TTL_MS = PRICE_REFRESH_CRON_MS;

/**
 * Marks older than this need feed attention (bar amber, "N need feed").
 * Server/trust guard; UI staleness now uses priceMarkStaleAfterMs.
 */
export const PRICE_MARK_ATTENTION_MS = 30 * 60 * 1000;

/** Age band used by computePriceFeedStatus and ops cache stats. */
export type PriceMarkAgeBand = "live" | "delayed" | "stale";

/** UI staleness threshold (ms) follows the cron window via priceCacheHealthStaleMinutes. */
export function priceMarkStaleAfterMs(now = Date.now()): number {
  return priceCacheHealthStaleMinutes(new Date(now)) * 60_000;
}

export function priceCacheTtlMs(assetClass: string): number {
  return assetClass === "bitcoin" ? CRYPTO_PRICE_TTL_MS : STOCK_PRICE_TTL_MS;
}

export function parsePriceTimestamp(
  value: Date | string | null | undefined,
): number | null {
  if (value == null) return null;
  const ts =
    value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isFinite(ts) ? ts : null;
}

/**
 * True when a cache row is still inside the Live band (age <= TTL).
 * Ops fresh counts and the badge use this. The cron skip gate is
 * {@link isPriceCacheFreshForRefresh} — 30 min is too wide for that check.
 */
export function isPriceCacheFresh(
  fetchedAt: Date | string | null | undefined,
  assetClass: string,
  now = Date.now(),
): boolean {
  const ts = parsePriceTimestamp(fetchedAt);
  if (ts == null) return false;
  return now - ts <= priceCacheTtlMs(assetClass);
}

/**
 * Cron/refresh skip only. True when this run should not re-fetch the symbol.
 * Five minutes inside the cron interval, so a late write on one tick is not
 * treated as fresh on the next. Do not use this for the Live badge.
 */
export function isPriceCacheFreshForRefresh(
  fetchedAt: Date | string | null | undefined,
  now = Date.now(),
): boolean {
  const ts = parsePriceTimestamp(fetchedAt);
  if (ts == null) return false;
  return now - ts <= PRICE_REFRESH_SKIP_TTL_MS;
}

/**
 * Last good mark is still safe for MTM / soft vendor failure retention.
 * Past this age a failed re-fetch counts as a hard feed miss.
 */
export function isPriceMarkWithinAttention(
  fetchedAt: Date | string | null | undefined,
  now = Date.now(),
): boolean {
  const ts = parsePriceTimestamp(fetchedAt);
  if (ts == null) return false;
  return now - ts < PRICE_MARK_ATTENTION_MS;
}

/**
 * Pure age classification for a priced position:
 * - live: age at or under the cache TTL (exactly one cron interval is still live)
 * - delayed: past the TTL, up through the stale threshold
 * - stale: older than priceMarkStaleAfterMs, or a missing timestamp
 *
 * Callers may further downgrade live to delayed when an equity session is closed.
 */
export function resolvePriceMarkAgeBand(
  priceUpdatedAt: Date | string | null | undefined,
  assetClass: string,
  now = Date.now(),
): PriceMarkAgeBand {
  const ts = parsePriceTimestamp(priceUpdatedAt);
  if (ts == null) return "stale";
  const ageMs = now - ts;
  if (ageMs < 0) return "live";
  // Health line is exclusive: exactly 35 min by day (200 at night) stays delayed.
  if (ageMs > priceMarkStaleAfterMs(now)) return "stale";
  if (ageMs <= priceCacheTtlMs(assetClass)) return "live";
  return "delayed";
}
