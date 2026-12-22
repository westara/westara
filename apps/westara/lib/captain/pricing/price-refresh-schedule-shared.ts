/**
 * Price refresh cadence policy — client-safe.
 *
 * Vercel invokes GET /api/prices/refresh (shard 0) at :00 and :30 from
 * 04:00 to 20:59 UTC (covers the Berlin market window 07–22 in CET and CEST)
 * and at 22:00 and 01:00 UTC as one cron (`?shard=0&shards=1`): it refreshes
 * the global marks and applies them to every fleet in the same Neon wake
 * (see vercel.json).
 *
 * Market window is Europe/Berlin wall time: daily 07:00–22:00
 * (EU cash open through US cash session for German captains, including
 * weekends). Market hours always run, with no price_cache read for the
 * decision.
 *
 * Off hours the clock skips before any Postgres call, except on a 3-hour UTC
 * grid ({@link PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC}) during the first
 * {@link PRICE_REFRESH_OFF_HOURS_CHECK_WINDOW_MINUTES} minutes. That grid is
 * "maybe run": shard 0 reads price_cache and refreshes when the mark is
 * missing, stale, or the lookup fails. Apply-only shards (if a run is ever
 * split again) run in the same window and do not read price_cache to decide. Gaps stay under the night
 * health line so Neon can suspend between ticks.
 */

/** Matches the vercel.json daytime 30-minute schedule for /api/prices/refresh. */
export const PRICE_REFRESH_CRON_INTERVAL_MS = 30 * 60 * 1000;

/**
 * On an off-hours cache check, refresh when the newest global mark is at
 * least this old. Lookup failure is treated as "no cache" and refreshes.
 */
export const PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS = 25 * 60 * 1000;

/**
 * Off-hours UTC hours when shard 0 may open Postgres. Three hours apart so the
 * gap stays under {@link PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES}.
 */
export const PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC = [
  1, 4, 7, 10, 13, 16, 19, 22,
] as const;

/**
 * Minutes after an off-hours check hour in which this wake may touch Postgres.
 * Covers the :00 run (and :02 apply-only shards if a run is split again).
 */
export const PRICE_REFRESH_OFF_HOURS_CHECK_WINDOW_MINUTES = 5;

/**
 * Health / ops: market-hours price cache age (minutes) that fails readiness.
 * 30-minute ticks plus up to ~1 min of shard-0 fetch time.
 */
export const PRICE_CACHE_HEALTH_STALE_MINUTES = 35;

/** Off-market (3-hour checks): age that fails readiness. */
export const PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES = 200;

/**
 * Stale threshold for the current cron window. Market hours use the 30-minute
 * line. Nights (outside 07:00–22:00 Europe/Berlin, any day) use the 3-hour line.
 */
export function priceCacheHealthStaleMinutes(now: Date = new Date()): number {
  return isPriceRefreshMarketActive(now)
    ? PRICE_CACHE_HEALTH_STALE_MINUTES
    : PRICE_CACHE_HEALTH_STALE_NIGHT_MINUTES;
}

export const PRICE_REFRESH_MARKET_TIME_ZONE = "Europe/Berlin";

/** Inclusive start hour (local), exclusive end hour (local). */
export const PRICE_REFRESH_MARKET_HOUR_START = 7;
export const PRICE_REFRESH_MARKET_HOUR_END = 22;

export type PriceRefreshMarketWindow = {
  timeZone: string;
  /** 1 = Monday … 7 = Sunday (ISO). */
  weekday: number;
  hour: number;
  minute: number;
  /** True when weekday parsed as 1–7 and hour in [start, end). */
  marketActive: boolean;
};

export type PriceRefreshCronDecision =
  | {
      run: true;
      reason:
        | "market_hours"
        | "off_hours_stale"
        | "no_cache_yet"
        | "force"
        | "apply_only";
      market: PriceRefreshMarketWindow;
      newestMarkAgeMs: number | null;
    }
  | {
      run: false;
      reason: "off_hours_fresh";
      market: PriceRefreshMarketWindow;
      newestMarkAgeMs: number;
      maxAgeMs: number;
    };

const WEEKDAY_MAP: Record<string, number> = {
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6,
  sun: 7,
};

/** Cached per timezone — avoid reallocating Intl on every cron tick. */
const berlinPartsFormatterCache = new Map<string, Intl.DateTimeFormat>();

function berlinPartsFormatter(timeZone: string): Intl.DateTimeFormat {
  let fmt = berlinPartsFormatterCache.get(timeZone);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat("en-GB", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    berlinPartsFormatterCache.set(timeZone, fmt);
  }
  return fmt;
}

/** Berlin weekday 1–7 and hour/minute for a UTC instant. */
export function berlinWallClockParts(
  now: Date,
  timeZone = PRICE_REFRESH_MARKET_TIME_ZONE,
): { weekday: number; hour: number; minute: number } {
  const parts = berlinPartsFormatter(timeZone).formatToParts(now);

  const weekdayToken =
    parts.find((p) => p.type === "weekday")?.value?.toLowerCase() ?? "";
  const hourRaw = parts.find((p) => p.type === "hour")?.value ?? "0";
  const minuteRaw = parts.find((p) => p.type === "minute")?.value ?? "0";
  // Strip non-digits (some engines use narrow no-break space / literals).
  const hour = Number.parseInt(hourRaw.replace(/\D/g, ""), 10);
  const minute = Number.parseInt(minuteRaw.replace(/\D/g, ""), 10);

  // Unknown token → 0 (not a real weekday) so a parse failure is never market hours.
  const weekday = WEEKDAY_MAP[weekdayToken.slice(0, 3)] ?? 0;

  return {
    weekday,
    hour: Number.isFinite(hour) ? hour : 0,
    minute: Number.isFinite(minute) ? minute : 0,
  };
}

export function isPriceRefreshMarketActive(
  now: Date,
  timeZone = PRICE_REFRESH_MARKET_TIME_ZONE,
): boolean {
  const { weekday, hour } = berlinWallClockParts(now, timeZone);
  // Unknown weekday token → 0, so a parse failure never counts as market hours.
  if (weekday < 1 || weekday > 7) return false;
  return (
    hour >= PRICE_REFRESH_MARKET_HOUR_START &&
    hour < PRICE_REFRESH_MARKET_HOUR_END
  );
}

export function describePriceRefreshMarketWindow(
  now: Date,
  timeZone = PRICE_REFRESH_MARKET_TIME_ZONE,
): PriceRefreshMarketWindow {
  const { weekday, hour, minute } = berlinWallClockParts(now, timeZone);
  return {
    timeZone,
    weekday,
    hour,
    minute,
    marketActive: isPriceRefreshMarketActive(now, timeZone),
  };
}

export type PriceRefreshClockGate =
  | {
      phase: "run";
      reason: "market_hours" | "force" | "apply_only";
      market: PriceRefreshMarketWindow;
    }
  | {
      /** Off-hours cache check: caller may read price_cache. */
      phase: "maybe";
      market: PriceRefreshMarketWindow;
    }
  | {
      phase: "skip";
      reason: "off_hours_clock";
      market: PriceRefreshMarketWindow;
      maxAgeMs: number;
    };

/** True when this off-hours instant is allowed to open Postgres. */
export function offHoursPriceCacheCheckDue(now: Date): boolean {
  const minute = now.getUTCMinutes();
  if (minute > PRICE_REFRESH_OFF_HOURS_CHECK_WINDOW_MINUTES) return false;
  const hour = now.getUTCHours();
  return (
    PRICE_REFRESH_OFF_HOURS_CHECK_HOURS_UTC as readonly number[]
  ).includes(hour);
}

/**
 * Clock-only gate. No price_cache read.
 * Market hours, force, and an apply-only shard inside an off-hours check
 * window run. Shard 0 inside that window is "maybe" (read the cache). Every
 * other off-hours tick skips.
 */
export function priceRefreshClockGate(input: {
  now?: Date;
  force?: boolean;
  applyOnly?: boolean;
  timeZone?: string;
}): PriceRefreshClockGate {
  const now = input.now ?? new Date();
  const market = describePriceRefreshMarketWindow(
    now,
    input.timeZone ?? PRICE_REFRESH_MARKET_TIME_ZONE,
  );

  if (input.force) {
    return { phase: "run", reason: "force", market };
  }
  if (market.marketActive) {
    return { phase: "run", reason: "market_hours", market };
  }
  if (offHoursPriceCacheCheckDue(now)) {
    if (input.applyOnly) {
      return { phase: "run", reason: "apply_only", market };
    }
    return { phase: "maybe", market };
  }
  return {
    phase: "skip",
    reason: "off_hours_clock",
    market,
    maxAgeMs: PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS,
  };
}

/**
 * Decide whether the price-refresh cron should run a full fleet refresh.
 * The cron calls this after {@link priceRefreshClockGate} returns "maybe",
 * when it has a price_cache timestamp (or a failed lookup).
 * @param newestMarkFetchedAt — max(price_cache.fetched_at), or null if empty / lookup failed
 * @param force — always run (tests / ops override)
 * @param applyOnly — extra shards (none since #336: one cron, shards=1) apply only; run even off-hours to apply shard-0 marks
 */
export function decidePriceRefreshCron(input: {
  now?: Date;
  newestMarkFetchedAt: Date | string | null | undefined;
  force?: boolean;
  offHoursMaxAgeMs?: number;
  timeZone?: string;
  applyOnly?: boolean;
}): PriceRefreshCronDecision {
  const now = input.now ?? new Date();
  const market = describePriceRefreshMarketWindow(
    now,
    input.timeZone ?? PRICE_REFRESH_MARKET_TIME_ZONE,
  );
  const maxAgeMs = input.offHoursMaxAgeMs ?? PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS;

  if (input.force) {
    return {
      run: true,
      reason: "force",
      market,
      newestMarkAgeMs: ageMs(input.newestMarkFetchedAt, now),
    };
  }

  if (input.applyOnly && !market.marketActive) {
    return {
      run: true,
      reason: "apply_only",
      market,
      newestMarkAgeMs: ageMs(input.newestMarkFetchedAt, now),
    };
  }

  if (market.marketActive) {
    return {
      run: true,
      reason: "market_hours",
      market,
      newestMarkAgeMs: ageMs(input.newestMarkFetchedAt, now),
    };
  }

  const newestMarkAgeMs = ageMs(input.newestMarkFetchedAt, now);
  if (newestMarkAgeMs == null) {
    return {
      run: true,
      reason: "no_cache_yet",
      market,
      newestMarkAgeMs: null,
    };
  }

  if (newestMarkAgeMs >= maxAgeMs) {
    return {
      run: true,
      reason: "off_hours_stale",
      market,
      newestMarkAgeMs,
    };
  }

  return {
    run: false,
    reason: "off_hours_fresh",
    market,
    newestMarkAgeMs,
    maxAgeMs,
  };
}

function ageMs(
  fetchedAt: Date | string | null | undefined,
  now: Date,
): number | null {
  if (fetchedAt == null) return null;
  const ts =
    fetchedAt instanceof Date
      ? fetchedAt.getTime()
      : Date.parse(String(fetchedAt));
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, now.getTime() - ts);
}

export function formatPriceRefreshSkipDetail(decision: {
  reason: string;
  newestMarkAgeMs?: number | null;
  maxAgeMs?: number;
}): string {
  if (decision.reason === "off_hours_clock") {
    return "Skipped — off-hours";
  }
  if (decision.reason === "off_hours_fresh") {
    const ageMin =
      decision.newestMarkAgeMs != null
        ? Math.round(decision.newestMarkAgeMs / 60_000)
        : null;
    const maxMin =
      decision.maxAgeMs != null
        ? Math.round(decision.maxAgeMs / 60_000)
        : Math.round(PRICE_REFRESH_OFF_HOURS_MAX_AGE_MS / 60_000);
    if (ageMin != null) {
      return `Skipped — off-hours cache fresh (${ageMin}m < ${maxMin}m)`;
    }
    return "Skipped — off-hours cache fresh";
  }
  return "Skipped";
}
