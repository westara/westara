import "server-only";

import {
  normalizeCurrencyCode,
  triangulateRate,
} from "@/lib/captain/fx/fx-shared";

/*
 * ECB euro foreign exchange reference rates (ECB Data Portal, keyless).
 * A daily statistic, not a live tick. ECB quotes units of CCY per 1 EUR, so
 * EUR per 1 CCY = 1 / observation. Non-EUR pairs triangulate through EUR.
 * BTC is not an ECB currency.
 */

const ECB_EXR_URL = "https://data-api.ecb.europa.eu/service/data/EXR";
const ECB_TIMEOUT_MS = 6_000;
/** A successful observation is re-fetched at most every 6 h (and on a new day). */
const ECB_HIT_TTL_MS = 6 * 60 * 60_000;
const ECB_FAILURE_TTL_MS = 5 * 60_000;
const FIAT_CODE = /^[A-Z]{3}$/;

export type EcbObservation = {
  /** Units of the currency per 1 EUR. */
  perEur: number;
  /** ISO observation date (TIME_PERIOD). */
  date: string;
};

export type EcbReferenceRate = {
  /** Units of `to` per 1 `from`. */
  rate: number;
  /** Observation date of the older leg. */
  asOfDate: string;
};

/** Parse the `csvdata` payload into the last observation. Null when unusable. */
export function parseEcbCsv(csv: string): EcbObservation | null {
  const lines = csv
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return null;
  const header = lines[0]?.split(",").map((h) => h.replace(/"/g, "").trim());
  const dateIdx = header?.indexOf("TIME_PERIOD") ?? -1;
  const valueIdx = header?.indexOf("OBS_VALUE") ?? -1;
  if (dateIdx < 0 || valueIdx < 0) return null;
  const cells = lines[lines.length - 1]
    ?.split(",")
    .map((c) => c.replace(/"/g, "").trim());
  const date = cells?.[dateIdx] ?? "";
  const perEur = Number(cells?.[valueIdx]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  if (!Number.isFinite(perEur) || perEur <= 0) return null;
  return { perEur, date };
}

type CacheEntry = {
  obs: EcbObservation | null;
  fetchedAt: number;
  day: string;
};
const cache = new Map<string, CacheEntry>();

export function resetEcbCacheForTests(): void {
  cache.clear();
}

function utcDay(now: number): string {
  return new Date(now).toISOString().slice(0, 10);
}

async function fetchObservation(
  ccy: string,
  fetchImpl: typeof fetch,
  now: number,
): Promise<EcbObservation | null> {
  const hit = cache.get(ccy);
  if (hit) {
    const ttl = hit.obs ? ECB_HIT_TTL_MS : ECB_FAILURE_TTL_MS;
    if (now - hit.fetchedAt < ttl && hit.day === utcDay(now)) return hit.obs;
  }
  let obs: EcbObservation | null = null;
  try {
    const url = `${ECB_EXR_URL}/D.${ccy}.EUR.SP00.A?lastNObservations=1&format=csvdata`;
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(ECB_TIMEOUT_MS),
      headers: { Accept: "text/csv", "User-Agent": "westara/1.0" },
      cache: "no-store",
    });
    if (res.ok) obs = parseEcbCsv(await res.text());
  } catch {
    obs = null;
  }
  cache.set(ccy, { obs, fetchedAt: now, day: utcDay(now) });
  return obs;
}

/**
 * ECB reference rate for a fiat pair, or null (BTC, unknown currency, ECB
 * down). Daily-cached in memory; failures are negative-cached for 5 minutes.
 */
export async function fetchEcbReferenceRate(
  from: string,
  to: string,
  deps: { fetchImpl?: typeof fetch; now?: () => number } = {},
): Promise<EcbReferenceRate | null> {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  if (f === t || !FIAT_CODE.test(f) || !FIAT_CODE.test(t)) return null;
  if (f === "BTC" || t === "BTC") return null;

  const fetchImpl = deps.fetchImpl ?? fetch;
  const now = (deps.now ?? Date.now)();
  const legs = [f, t].filter((c) => c !== "EUR");
  const observed = await Promise.all(
    legs.map((c) => fetchObservation(c, fetchImpl, now)),
  );
  const hub = new Map<string, number>();
  let asOfDate = "";
  for (let i = 0; i < legs.length; i += 1) {
    const obs = observed[i];
    const leg = legs[i];
    if (!obs || !leg) return null;
    hub.set(leg, 1 / obs.perEur); // EUR per 1 CCY
    if (!asOfDate || obs.date < asOfDate) asOfDate = obs.date;
  }
  const rate = triangulateRate(f, t, hub);
  return rate != null && rate > 0 && asOfDate ? { rate, asOfDate } : null;
}
