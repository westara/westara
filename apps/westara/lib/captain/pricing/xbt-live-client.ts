import "server-only";

import {
  parseXbtDailyReference,
  parseXbtDailyReferenceSeries,
  parseXbtLivePrintUsd,
  XBT_LIVE_DAILY_URL,
  XBT_LIVE_LATEST_URL,
  XBT_LIVE_MIN_POLL_MS,
  type XbtDailyReference,
} from "@/lib/captain/pricing/xbt-live-shared";

const FETCH_TIMEOUT_MS = 12_000;

export type XbtReferenceSkipReason = "http_status" | "parse" | "not_found";

export type XbtReferenceSnapshot = {
  reference: XbtDailyReference | null;
  /** Live print in USD. Not the mark. */
  livePrintUsd: number | null;
  /** Set when `reference` is null. Callers log `pricing.xbt_live.mark_skipped`. */
  skipReason: XbtReferenceSkipReason | null;
};

function emptySnapshot(
  skipReason: XbtReferenceSkipReason,
): XbtReferenceSnapshot {
  return { reference: null, livePrintUsd: null, skipReason };
}

type Cache = { at: number; snapshot: XbtReferenceSnapshot };

let cache: Cache | null = null;
let inflight: Promise<XbtReferenceSnapshot> | null = null;

/**
 * Last finalized XBT daily reference, plus the live print from the same payload.
 * One shared fetch, cached for a minute. The price cron and the Ops probe
 * share it. A failed parse is cached too, so a bad payload is not polled
 * again inside the minute.
 */
export async function fetchXbtReferenceSnapshot(): Promise<XbtReferenceSnapshot> {
  const now = Date.now();
  if (cache && now - cache.at < XBT_LIVE_MIN_POLL_MS) return cache.snapshot;
  if (inflight) return inflight;
  inflight = load(now).finally(() => {
    inflight = null;
  });
  return inflight;
}

/** Mark only. The live print is not returned here. */
export async function fetchXbtDailyReference(): Promise<XbtDailyReference | null> {
  return (await fetchXbtReferenceSnapshot()).reference;
}

type SeriesCache = { at: number; days: XbtDailyReference[] };

let seriesCache: SeriesCache | null = null;
let seriesInflight: Promise<XbtDailyReference[]> | null = null;

/**
 * Finalized daily reference series. Cached for a minute per isolate.
 * Callers ask only when the stored tape is shorter than the span.
 */
export async function fetchXbtDailyReferenceSeries(): Promise<
  XbtDailyReference[]
> {
  const now = Date.now();
  if (seriesCache && now - seriesCache.at < XBT_LIVE_MIN_POLL_MS) {
    return seriesCache.days;
  }
  if (seriesInflight) return seriesInflight;
  seriesInflight = loadSeries(now).finally(() => {
    seriesInflight = null;
  });
  return seriesInflight;
}

async function loadSeries(now: number): Promise<XbtDailyReference[]> {
  try {
    const res = await fetch(XBT_LIVE_DAILY_URL, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      seriesCache = { at: now, days: [] };
      return [];
    }
    const days = parseXbtDailyReferenceSeries(await res.json());
    seriesCache = { at: now, days };
    return days;
  } catch {
    seriesCache = { at: now, days: [] };
    return [];
  }
}

async function load(now: number): Promise<XbtReferenceSnapshot> {
  try {
    const res = await fetch(XBT_LIVE_LATEST_URL, {
      headers: { accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      const snapshot = emptySnapshot(
        res.status === 404 ? "not_found" : "http_status",
      );
      cache = { at: now, snapshot };
      return snapshot;
    }
    const payload: unknown = await res.json();
    const reference = parseXbtDailyReference(payload);
    const snapshot = {
      reference,
      livePrintUsd: parseXbtLivePrintUsd(payload),
      skipReason: reference ? null : ("parse" as const),
    };
    cache = { at: now, snapshot };
    return snapshot;
  } catch {
    const snapshot = emptySnapshot("http_status");
    cache = { at: now, snapshot };
    return snapshot;
  }
}

/** Test hook. The cron relies on the minute cache. */
export function resetXbtDailyReferenceCache(): void {
  cache = null;
  inflight = null;
  seriesCache = null;
  seriesInflight = null;
}
