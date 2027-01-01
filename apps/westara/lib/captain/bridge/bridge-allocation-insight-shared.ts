/**
 * Quiet Allokation insights: 30-day price deltas from dated sparkline closes,
 * and a deterministic BTC weight fact from the AUM tape. Facts only — no advice.
 */

/** ~30 calendar days of daily closes on the Fleet sparkline. */
export const BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS = 30;

/** Claim window for “highest share since N months”. */
export const BRIDGE_ALLOCATION_BTC_SHARE_FACT_MONTHS = 6;

/** Need at least this many weighted nights in the window before claiming. */
const BTC_SHARE_FACT_MIN_POINTS = 40;

/** Current weight must be within this of the window max (percentage points). */
const BTC_SHARE_FACT_EPS_PCT = 0.05;

export type BridgeAllocationFact = {
  kind: "btc_share_high";
  /** Current BTC weight of total AUM (0–100), one-decimal ready. */
  weightPct: number;
  months: number;
};

/**
 * Percent change from a close `lookbackSessions` points ago to the latest close.
 * Returns null when the series is too short or a close is non-positive.
 */
export function priceChangePctFromCloses(
  closes: readonly number[],
  lookbackSessions = BRIDGE_ALLOCATION_PRICE_LOOKBACK_SESSIONS,
): number | null {
  if (
    !Number.isFinite(lookbackSessions) ||
    lookbackSessions < 1 ||
    closes.length <= lookbackSessions
  ) {
    return null;
  }
  const now = closes[closes.length - 1];
  const then = closes[closes.length - 1 - lookbackSessions];
  if (now == null || then == null) return null;
  if (!Number.isFinite(now) || !Number.isFinite(then)) return null;
  if (!(then > 0) || !(now > 0)) return null;
  return ((now - then) / then) * 100;
}

/** The "30 T" column: calendar days, not stored bars. */
export const BRIDGE_ALLOCATION_PRICE_LOOKBACK_DAYS = 30;

/**
 * The baseline bar may sit at most this many days before the target date
 * (weekend + holiday). A wider hole means the tape is gappy: hide the delta
 * instead of comparing against an older, unrelated price.
 */
export const BRIDGE_ALLOCATION_PRICE_BASELINE_MAX_GAP_DAYS = 5;

function isoDayMs(isoDate: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const ms = Date.parse(`${isoDate}T00:00:00.000Z`);
  return Number.isFinite(ms) ? ms : null;
}

const DAY_MS = 86_400_000;

export type PriceChangeEnds = {
  nowIndex: number;
  thenIndex: number;
};

/**
 * Indexes of the latest close and the baseline close `days` calendar days
 * earlier. Baseline = last close on or before (latest date − days), within
 * `maxGapDays`. Null when dates are missing or misaligned, the tape is too
 * short or gappy, or a close is non-positive.
 */
export function priceChangeEnds(
  closes: readonly number[],
  dates: readonly string[] | null | undefined,
  options?: { days?: number; maxGapDays?: number },
): PriceChangeEnds | null {
  const days = options?.days ?? BRIDGE_ALLOCATION_PRICE_LOOKBACK_DAYS;
  const maxGapDays =
    options?.maxGapDays ?? BRIDGE_ALLOCATION_PRICE_BASELINE_MAX_GAP_DAYS;
  if (!Number.isFinite(days) || days < 1) return null;
  if (!dates || dates.length !== closes.length || closes.length < 2) {
    return null;
  }
  const lastIdx = closes.length - 1;
  const lastMs = isoDayMs(dates[lastIdx] ?? "");
  const now = closes[lastIdx];
  if (lastMs == null || now == null || !Number.isFinite(now) || !(now > 0)) {
    return null;
  }
  const targetMs = lastMs - days * DAY_MS;
  let prevMs = lastMs;
  for (let i = lastIdx - 1; i >= 0; i--) {
    const ms = isoDayMs(dates[i] ?? "");
    // Unsorted or broken tape: refuse rather than guess.
    if (ms == null || ms >= prevMs) return null;
    prevMs = ms;
    if (ms > targetMs) continue;
    if (targetMs - ms > maxGapDays * DAY_MS) return null;
    const then = closes[i];
    if (then == null || !Number.isFinite(then) || !(then > 0)) return null;
    return { nowIndex: lastIdx, thenIndex: i };
  }
  return null;
}

/**
 * Dollar close for one bar on a US listing tape.
 *
 * The history backfill stores a cent quote in dollars (`347.370000`).
 * The live mark stores that quote already in euros (dollars × that day's
 * rate), which does not land on a cent (`250.920461`). A cent print is left
 * alone, so a real one-day drop is not rewritten. Callers then convert the
 * dollar close once.
 */
export function usdTapeClose(close: number, eurPerUsd: number): number {
  if (!(close > 0) || !(eurPerUsd > 0) || !Number.isFinite(close)) return close;
  if (!Number.isFinite(eurPerUsd)) return close;
  const cent = Math.round(close * 100) / 100;
  if (Math.abs(close - cent) <= 1e-4) return cent;
  const usd = close / eurPerUsd;
  const usdCent = Math.round(usd * 100) / 100;
  if (Math.abs(usd - usdCent) > 0.0015) return close;
  if (Math.abs(usdCent * eurPerUsd - close) > 0.002) return close;
  return usdCent;
}

/**
 * Instrument price change over `days` calendar days, from dated closes
 * (oldest → newest, same length). Pure price performance: buys and sells do
 * not move it. Pass `toDisplay` to price both ends in one currency; a missing
 * or non-positive conversion hides the delta.
 *
 * Counting bars instead of days was the bug behind "+37,8 %" for MSTR: a tape
 * with missing bars reached ~7 weeks back into a steep rally.
 */
export function priceChangePctOverDays(
  closes: readonly number[],
  dates: readonly string[] | null | undefined,
  options?: {
    days?: number;
    maxGapDays?: number;
    /** Close in display currency, or null when that day's rate is missing. */
    toDisplay?: (close: number, date: string) => number | null;
  },
): number | null {
  const ends = priceChangeEnds(closes, dates, options);
  if (!ends || !dates) return null;
  const nowClose = closes[ends.nowIndex];
  const thenClose = closes[ends.thenIndex];
  if (nowClose == null || thenClose == null) return null;
  const toDisplay = options?.toDisplay;
  const now = toDisplay
    ? toDisplay(nowClose, dates[ends.nowIndex] ?? "")
    : nowClose;
  const then = toDisplay
    ? toDisplay(thenClose, dates[ends.thenIndex] ?? "")
    : thenClose;
  if (now == null || then == null) return null;
  if (!Number.isFinite(now) || !Number.isFinite(then)) return null;
  if (!(then > 0) || !(now > 0)) return null;
  return ((now - then) / then) * 100;
}

/** One stored FX lookup: quote currency → display currency on an ISO date. */
export type AllocationDeltaFxNeed = {
  currency: string;
  date: string;
};

/** Calendar-day windows offered by the Allocation return column. */
export const BRIDGE_ALLOCATION_DELTA_DAYS = [7, 30, 90] as const;

/**
 * Endpoint dates for rows whose quote currency is not the display currency.
 * Same-currency rows and rows without a quote need no rate. Callers hide the
 * delta when a returned pair has no stored rate.
 */
export function allocationDeltaFxNeeds(
  rows: readonly {
    marketValue?: number;
    quoteCurrency?: string | null;
    sparklineCloses?: readonly number[];
    sparklineDates?: readonly string[];
  }[],
  displayCurrency: string,
  windows: readonly number[] = BRIDGE_ALLOCATION_DELTA_DAYS,
): AllocationDeltaFxNeed[] {
  const display = displayCurrency.trim().toUpperCase();
  if (!display) return [];
  const seen = new Set<string>();
  const needs: AllocationDeltaFxNeed[] = [];
  for (const row of rows) {
    if (row.marketValue != null && !(row.marketValue > 0)) continue;
    const quote = (row.quoteCurrency ?? "").trim().toUpperCase();
    if (!quote || quote === display) continue;
    for (const days of windows) {
      const ends = priceChangeEnds(
        row.sparklineCloses ?? [],
        row.sparklineDates,
        { days },
      );
      if (!ends || !row.sparklineDates) continue;
      for (const index of [ends.thenIndex, ends.nowIndex]) {
        const date = row.sparklineDates[index];
        if (!date) continue;
        const key = `${quote}:${date}`;
        if (seen.has(key)) continue;
        seen.add(key);
        needs.push({ currency: quote, date });
      }
    }
  }
  return needs;
}

function isoDaysBefore(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Footer fact for the Bridge allocation. The AUM history stores a BTC-only
 * weight (no XBT history), so a book with both coins cannot be checked on the
 * combined "Bitcoin" share the footer label names: hide it until a combined
 * history exists. BTC-only books keep the BTC share and history check.
 */
export function buildBridgeAllocationFact(
  treasury: { btcValue: number; xbtValue: number; btcPct: number },
  series: readonly { date: string; btcWeight?: number | null }[],
  options?: { months?: number; asOf?: string },
): BridgeAllocationFact | null {
  if (treasury.btcValue > 0 && treasury.xbtValue > 0) return null;
  return buildBtcShareHighFact(treasury.btcPct, series, options);
}

/**
 * When live BTC weight is at (or within eps of) its maximum over the last
 * `months`, return a quiet fact. Hide when history is thin or weight is not
 * at a high.
 */
export function buildBtcShareHighFact(
  currentWeightPct: number | null | undefined,
  series: readonly { date: string; btcWeight?: number | null }[],
  options?: { months?: number; asOf?: string },
): BridgeAllocationFact | null {
  if (
    currentWeightPct == null ||
    !Number.isFinite(currentWeightPct) ||
    !(currentWeightPct > 0)
  ) {
    return null;
  }
  const months = options?.months ?? BRIDGE_ALLOCATION_BTC_SHARE_FACT_MONTHS;
  if (!Number.isFinite(months) || months < 1) return null;

  const asOf =
    options?.asOf ??
    series.reduce<string | null>((latest, point) => {
      if (!point.date) return latest;
      if (latest == null || point.date > latest) return point.date;
      return latest;
    }, null);
  if (!asOf) return null;

  const windowStart = isoDaysBefore(asOf, Math.round(months * 30));
  const weights: number[] = [];
  for (const point of series) {
    if (point.date < windowStart || point.date > asOf) continue;
    const w = point.btcWeight;
    if (w == null || !Number.isFinite(w) || w < 0) continue;
    weights.push(w);
  }
  if (weights.length < BTC_SHARE_FACT_MIN_POINTS) return null;

  let max = weights[0] ?? 0;
  for (let i = 1; i < weights.length; i++) {
    const w = weights[i] ?? 0;
    if (w > max) max = w;
  }
  if (currentWeightPct + BTC_SHARE_FACT_EPS_PCT < max) return null;

  return {
    kind: "btc_share_high",
    weightPct: round1(currentWeightPct),
    months,
  };
}
