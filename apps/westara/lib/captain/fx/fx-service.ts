import "server-only";

import { and, desc, eq, lte } from "drizzle-orm";

import { fetchBtcPriceInEur } from "@/lib/captain/fx/fx-coingecko";
import { fetchEcbReferenceRate } from "@/lib/captain/fx/fx-ecb";
import { fetchPolygonFxPair } from "@/lib/captain/fx/fx-polygon";
import {
  DEFAULT_PORTFOLIO_BASE,
  ECB_REFERENCE_SOURCE,
  FX_FALLBACK_SOURCE,
  FX_MEMORY_TTL_MS,
  FX_STALE_MS,
  FxRateMissingError,
  type FxRateQuote,
  fxDbRateTooOld,
  fxStaticFallbackAllowed,
  historicalFxKey,
  isEcbReferenceSource,
  isNonBookableFxSource,
  normalizeCurrencyCode,
  triangulateRate,
  usdEurRateForMark,
} from "@/lib/captain/fx/fx-shared";
import { fetchYahooFxPair } from "@/lib/captain/fx/fx-yahoo";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { type CaptainDb, withOwnerDb, withServiceDb } from "@/lib/db";
import { fxRates } from "@/lib/db/domain-schema";

type MemoryEntry = {
  rate: number;
  fetchedAt: number;
  asOfDate: string;
  /** Where the rate came from; a memory hit reports it, never "fresh memory". */
  source: string;
  /** Carried to every memory hit so a stale / fallback rate stays stale. */
  stale: boolean;
};

export { FX_FALLBACK_SOURCE };

const memoryCache = new Map<string, MemoryEntry>();
const inflightFxQuotes = new Map<string, Promise<FxRateQuote>>();

function cacheKey(from: string, to: string, date?: string) {
  return `${from}:${to}:${date ?? "latest"}`;
}

function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date());
}

function numEnv(name: string, fallback: number): number {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function fallbackRatesToEur(): Map<string, number> {
  return new Map([
    ["USD", numEnv("EUR_USD_FALLBACK_RATE", 0.92)],
    ["CAD", numEnv("EUR_CAD_FALLBACK_RATE", 0.68)],
    ["GBP", numEnv("EUR_GBP_FALLBACK_RATE", 1.17)],
    ["CHF", numEnv("EUR_CHF_FALLBACK_RATE", 1.05)],
    ["BTC", numEnv("EUR_BTC_FALLBACK_RATE", 95_000)],
  ]);
}

/**
 * Real fiat→EUR rate for a BTC cross leg: Polygon when keyed (as before), else
 * a fresh, trusted rate already fetched today (memory or fx_rates), else the
 * keyless Yahoo rate. Null means only the static env value is left.
 */
async function fiatToEurForCross(
  ccy: string,
  creds: Awaited<ReturnType<typeof resolvePricingCredentials>>,
): Promise<number | null> {
  if (creds.polygonApiKey) {
    try {
      const toEur = await fetchPolygonFxPair(ccy, "EUR", creds.polygonApiKey);
      if (toEur && toEur > 0) return toEur;
    } catch {
      // try stored rates
    }
  }
  const today = todayBerlin();
  const mem = readMemory(ccy, "EUR", today);
  if (mem && !mem.stale && mem.rate > 0) return mem.rate;
  const row = await withServiceDb((db) => loadDbRate(db, ccy, "EUR", today));
  if (
    row &&
    !row.untrusted &&
    row.asOfDate === today &&
    Date.now() - row.fetchedAt.getTime() <= FX_STALE_MS
  ) {
    return row.rate;
  }
  const yahoo = await fetchYahooFxPair(ccy, "EUR");
  return yahoo && yahoo > 0 ? yahoo : null;
}

/**
 * BTC ↔ fiat cross rate through EUR. The fiat leg comes from
 * {@link fiatToEurForCross}; when it (or the BTC leg) is a static env value, the cross is a
 * fallback too and is labelled so (never "coingecko").
 */
async function btcCrossRate(
  from: string,
  to: string,
  btcEur: number,
  btcIsFallback: boolean,
  creds: Awaited<ReturnType<typeof resolvePricingCredentials>>,
): Promise<{ rate: number; fallback: boolean } | null> {
  const hub = fallbackRatesToEur();
  hub.set("BTC", btcEur);
  let fallback = btcIsFallback;

  for (const ccy of [from, to]) {
    if (ccy === "BTC" || ccy === "EUR") continue;
    const fiatToEur = await fiatToEurForCross(ccy, creds);
    if (fiatToEur != null) {
      hub.set(ccy, fiatToEur);
    } else {
      // Static env hub value for this leg.
      fallback = true;
    }
  }

  const rate = triangulateRate(from, to, hub);
  return rate != null && rate > 0 ? { rate, fallback } : null;
}

function fallbackRate(from: string, to: string): number | null {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  if (f === t) return 1;
  return triangulateRate(f, t, fallbackRatesToEur());
}

function dec(value: number): string {
  return value.toFixed(6);
}

/**
 * A stored rate is untrusted when it was saved from a static fallback: source
 * "fallback", or a value equal to the static fallback for that pair (the old
 * code saved the €95,000 BTC fallback and its crosses labelled "coingecko").
 * Untrusted rows are always read as stale. Compared at the stored 6-decimal
 * precision.
 */
export function isFallbackFxRow(row: {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  source: string | null | undefined;
}): boolean {
  if (
    String(row.source ?? "")
      .trim()
      .toLowerCase() === FX_FALLBACK_SOURCE
  ) {
    return true;
  }
  const fb = fallbackRate(row.fromCurrency, row.toCurrency);
  if (fb == null || fb === 1) return false;
  return dec(row.rate) === dec(fb);
}

type DbFxRow = {
  rate: number;
  asOfDate: string;
  source: string;
  fetchedAt: Date;
  /** Saved from a static fallback: never fresh, labelled "fallback". */
  untrusted: boolean;
};

/** Rows scanned so an old fallback row does not hide the real rate before it. */
const FX_DB_LOOKBACK_ROWS = 5;

async function loadDbRate(
  db: CaptainDb,
  from: string,
  to: string,
  asOfDate: string,
): Promise<DbFxRow | null> {
  const rows = await db
    .select()
    .from(fxRates)
    .where(
      and(
        eq(fxRates.fromCurrency, from),
        eq(fxRates.toCurrency, to),
        lte(fxRates.asOfDate, asOfDate),
      ),
    )
    .orderBy(desc(fxRates.asOfDate), desc(fxRates.fetchedAt))
    .limit(FX_DB_LOOKBACK_ROWS);

  let firstUntrusted: DbFxRow | null = null;
  for (const row of rows) {
    const rate = Number(row.rate);
    if (!Number.isFinite(rate) || rate <= 0) continue;
    const untrusted = isFallbackFxRow({
      fromCurrency: from,
      toCurrency: to,
      rate,
      source: row.source,
    });
    const parsed: DbFxRow = {
      rate,
      asOfDate: row.asOfDate,
      source: untrusted ? FX_FALLBACK_SOURCE : (row.source ?? "db"),
      fetchedAt: row.fetchedAt,
      untrusted,
    };
    // Prefer the newest real rate; it is still flagged stale by age below.
    if (!untrusted) return parsed;
    firstUntrusted ??= parsed;
  }
  return firstUntrusted;
}

async function upsertFxRate(entry: {
  fromCurrency: string;
  toCurrency: string;
  rate: number;
  asOfDate: string;
  source: string;
}) {
  await withOwnerDb((db) =>
    db
      .insert(fxRates)
      .values({
        fromCurrency: entry.fromCurrency,
        toCurrency: entry.toCurrency,
        rate: dec(entry.rate),
        asOfDate: entry.asOfDate,
        source: entry.source,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [fxRates.fromCurrency, fxRates.toCurrency, fxRates.asOfDate],
        set: {
          rate: dec(entry.rate),
          source: entry.source,
          fetchedAt: new Date(),
        },
      }),
  );
}

async function fetchAlphaVantageFx(
  from: string,
  to: string,
  apiKey: string,
): Promise<number | null> {
  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "CURRENCY_EXCHANGE_RATE");
  url.searchParams.set("from_currency", from);
  url.searchParams.set("to_currency", to);
  url.searchParams.set("apikey", apiKey);

  try {
    const res = await fetch(url, {
      next: { revalidate: 0 },
      signal: AbortSignal.timeout(4_000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      "Realtime Currency Exchange Rate"?: {
        "5. Exchange Rate"?: string;
      };
    };
    const rate = Number(
      data["Realtime Currency Exchange Rate"]?.["5. Exchange Rate"],
    );
    return Number.isFinite(rate) && rate > 0 ? rate : null;
  } catch {
    return null;
  }
}

type LiveRate = {
  rate: number;
  source: string;
  /** Observation date, set for the daily ECB reference rate only. */
  observedOn?: string;
};

async function fetchLiveRate(
  from: string,
  to: string,
): Promise<LiveRate | null> {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  if (f === t) return { rate: 1, source: "identity" };

  const creds = await resolvePricingCredentials();

  if (f === "BTC" || t === "BTC") {
    try {
      const liveBtcEur = await fetchBtcPriceInEur(creds.coingeckoApiKey);
      const btcIsFallback = !(liveBtcEur != null && liveBtcEur > 0);
      // CoinGecko down: the static €95,000 is a fallback, never "coingecko".
      const btcEur = btcIsFallback
        ? (fallbackRatesToEur().get("BTC") ?? null)
        : liveBtcEur;
      const btcSource = btcIsFallback ? FX_FALLBACK_SOURCE : "coingecko";
      if (btcEur && btcEur > 0) {
        if (f === "BTC" && t === "EUR") {
          return { rate: btcEur, source: btcSource };
        }
        if (f === "EUR" && t === "BTC") {
          return { rate: 1 / btcEur, source: btcSource };
        }
        const cross = await btcCrossRate(f, t, btcEur, btcIsFallback, creds);
        if (cross) {
          return {
            rate: cross.rate,
            source: cross.fallback ? FX_FALLBACK_SOURCE : "coingecko",
          };
        }
      }
    } catch {
      // fall through to fiat providers / fallback hub
    }
  }

  if (creds.polygonApiKey) {
    try {
      const direct = await fetchPolygonFxPair(f, t, creds.polygonApiKey);
      if (direct && direct > 0) {
        return { rate: direct, source: "polygon" };
      }
      if (t === "EUR" && f !== "EUR") {
        const toEur = await fetchPolygonFxPair(f, "EUR", creds.polygonApiKey);
        if (toEur && toEur > 0) {
          return { rate: toEur, source: "polygon" };
        }
      }
    } catch {
      // fall through
    }
  }

  if (creds.alphaVantageApiKey) {
    const av = await fetchAlphaVantageFx(f, t, creds.alphaVantageApiKey);
    if (av && av > 0) return { rate: av, source: "alpha_vantage" };
  }

  // Keyless real rate before the static table (fallback = never fresh).
  const yahoo = await fetchYahooFxPair(f, t);
  if (yahoo && yahoo > 0) return { rate: yahoo, source: "yahoo_fx" };

  // ECB daily reference (keyless) before the static table. Not a live tick:
  // callers show it with its observation date and never persist or book it.
  const ecb = await fetchEcbReferenceRate(f, t);
  if (ecb) {
    return {
      rate: ecb.rate,
      source: ECB_REFERENCE_SOURCE,
      observedOn: ecb.asOfDate,
    };
  }

  const fb = fallbackRate(f, t);
  if (fb != null) return { rate: fb, source: FX_FALLBACK_SOURCE };

  return null;
}

function readMemory(
  from: string,
  to: string,
  date?: string,
): MemoryEntry | null {
  const entry = memoryCache.get(cacheKey(from, to, date));
  if (!entry) return null;
  if (Date.now() - entry.fetchedAt > FX_MEMORY_TTL_MS) {
    memoryCache.delete(cacheKey(from, to, date));
    return null;
  }
  return entry;
}

function writeMemory(
  from: string,
  to: string,
  rate: number,
  asOfDate: string,
  date: string | undefined,
  meta: { source: string; stale: boolean },
) {
  memoryCache.set(cacheKey(from, to, date), {
    rate,
    fetchedAt: Date.now(),
    asOfDate,
    source: meta.source,
    stale: meta.stale,
  });
}

export async function getFxRate(
  from: string,
  to: string = DEFAULT_PORTFOLIO_BASE,
  asOfDate?: string,
): Promise<number> {
  const quote = await getFxRateQuote(from, to, asOfDate);
  return quote.rate;
}

export async function getCurrentFxRate(
  from: string,
  to: string = DEFAULT_PORTFOLIO_BASE,
): Promise<number> {
  return getFxRate(from, to, todayBerlin());
}

/**
 * A static fallback (USD 0.92, BTC 95_000) is not a trade-date rate.
 * Persist paths throw the same error as a missing quote so the row is not booked.
 */
function historicalRateOrThrow(quote: FxRateQuote, date: string): number {
  // Static fallback and the daily ECB reference rate are not trade-date rates.
  if (isNonBookableFxSource(quote.source)) {
    throw new FxRateMissingError(quote.fromCurrency, quote.toCurrency, date);
  }
  return quote.rate;
}

/** Trade-date rate for persisting. Throws FxRateMissingError instead of 1 or a static fallback. */
export async function getHistoricalFxRate(
  from: string,
  to: string,
  date: string,
): Promise<number> {
  const quote = await getFxRateQuote(from, to, date);
  return historicalRateOrThrow(quote, date);
}

export type HistoricalFxLookup = (
  from: string,
  to: string,
  date: string,
) => Promise<number>;

const FX_PREFETCH_CONCURRENCY = 4;

/**
 * Resolve distinct (currency, date) pairs before a ledger transaction opens so
 * the per-row lookup inside it does no FX I/O. Unknown pairs fall back to
 * getHistoricalFxRate.
 */
export async function prefetchHistoricalFxRates(
  pairs: ReadonlyArray<{ currency: string; date: string }>,
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): Promise<HistoricalFxLookup> {
  const base = normalizeCurrencyCode(baseCurrency);
  const pending = new Map<string, { from: string; date: string }>();
  for (const pair of pairs) {
    const from = normalizeCurrencyCode(pair.currency ?? "");
    const date = String(pair.date ?? "").slice(0, 10);
    if (!from || from === base || !date) continue;
    pending.set(historicalFxKey(from, base, date), { from, date });
  }

  const resolved = new Map<string, FxRateQuote>();
  const queue = [...pending];
  const worker = async () => {
    while (queue.length > 0) {
      const next = queue.shift();
      if (!next) return;
      const [key, { from, date }] = next;
      resolved.set(key, await getFxRateQuote(from, base, date));
    }
  };
  await Promise.all(
    Array.from(
      { length: Math.min(FX_PREFETCH_CONCURRENCY, queue.length) },
      worker,
    ),
  );

  return async (from, to, date) => {
    const quote = resolved.get(historicalFxKey(from, to, date));
    if (!quote) return getHistoricalFxRate(from, to, date);
    return historicalRateOrThrow(quote, date);
  };
}

/**
 * EUR per 1 USD from the FX cache, or null when the quote is missing or
 * only the static fallback. Price writers skip the mark on null.
 */
export async function resolveUsdEurRateForMark(): Promise<number | null> {
  try {
    return usdEurRateForMark(await getFxRateQuote("USD", "EUR"));
  } catch {
    return null;
  }
}

export async function getFxRateQuote(
  from: string,
  to: string = DEFAULT_PORTFOLIO_BASE,
  asOfDate?: string,
): Promise<FxRateQuote> {
  const f = normalizeCurrencyCode(from);
  const t = normalizeCurrencyCode(to);
  const targetDate = asOfDate ?? todayBerlin();

  if (f === t) {
    return {
      fromCurrency: f,
      toCurrency: t,
      rate: 1,
      asOfDate: targetDate,
      source: "identity",
      fetchedAt: new Date().toISOString(),
    };
  }

  const mem = readMemory(f, t, targetDate);
  if (mem) {
    // Keep the original source + stale flag so a fallback / stale rate still
    // lights the freshness marker on the next read.
    return {
      fromCurrency: f,
      toCurrency: t,
      rate: mem.rate,
      asOfDate: mem.asOfDate,
      source: mem.source,
      fetchedAt: new Date(mem.fetchedAt).toISOString(),
      stale: mem.stale,
    };
  }

  const inflightKey = `${f}:${t}:${targetDate}`;
  const existingInflight = inflightFxQuotes.get(inflightKey);
  if (existingInflight) return existingInflight;

  const work = withServiceDb(async (db) => {
    const today = todayBerlin();
    const dbRow = await loadDbRate(db, f, t, targetDate);
    const isToday = targetDate === today;
    const stale =
      dbRow != null &&
      (dbRow.untrusted ||
        fxDbRateTooOld(dbRow.asOfDate, targetDate) ||
        (isToday && Date.now() - dbRow.fetchedAt.getTime() > FX_STALE_MS));

    // Fresh DB hit for today, or a close-enough cached rate for a trade date.
    // Historical rows must never be rewritten with live market FX.
    if (dbRow && !stale) {
      writeMemory(f, t, dbRow.rate, dbRow.asOfDate, targetDate, {
        source: dbRow.source,
        stale: false,
      });
      return {
        fromCurrency: f,
        toCurrency: t,
        rate: dbRow.rate,
        asOfDate: dbRow.asOfDate,
        source: dbRow.source,
        fetchedAt: dbRow.fetchedAt.toISOString(),
        stale: false,
      };
    }

    // Live quotes only for "today" mark-to-market / same-day entry.
    // Never stamp a live rate onto a past asOfDate (corrupts historical ledger).
    if (isToday) {
      const live = await fetchLiveRate(f, t);
      if (
        live &&
        live.source !== FX_FALLBACK_SOURCE &&
        !isEcbReferenceSource(live.source)
      ) {
        await upsertFxRate({
          fromCurrency: f,
          toCurrency: t,
          rate: live.rate,
          asOfDate: targetDate,
          source: live.source,
        });
        writeMemory(f, t, live.rate, targetDate, targetDate, {
          source: live.source,
          stale: false,
        });
        return {
          fromCurrency: f,
          toCurrency: t,
          rate: live.rate,
          asOfDate: targetDate,
          source: live.source,
          fetchedAt: new Date().toISOString(),
          stale: false,
        };
      }

      // Live providers missed; the ECB daily reference rate beats the static
      // fallback and any stored rate from an earlier day. In memory only: it is
      // never saved to fx_rates (no row could pose as a trade-date or live rate)
      // and is always flagged stale so no reader treats it as a live tick.
      if (
        live &&
        isEcbReferenceSource(live.source) &&
        live.observedOn &&
        !(dbRow && !dbRow.untrusted && dbRow.asOfDate >= live.observedOn)
      ) {
        writeMemory(f, t, live.rate, live.observedOn, targetDate, {
          source: ECB_REFERENCE_SOURCE,
          stale: true,
        });
        return {
          fromCurrency: f,
          toCurrency: t,
          rate: live.rate,
          asOfDate: live.observedOn,
          source: ECB_REFERENCE_SOURCE,
          fetchedAt: new Date().toISOString(),
          stale: true,
        };
      }

      // Providers failed. A real stored rate (even an old one) beats the static
      // fallback; both are flagged stale. A fallback is never saved, so it
      // cannot pose as today's rate for the next 6 h or for trade-date lookups.
      if (dbRow && !dbRow.untrusted) {
        writeMemory(f, t, dbRow.rate, dbRow.asOfDate, targetDate, {
          source: dbRow.source,
          stale: true,
        });
        return {
          fromCurrency: f,
          toCurrency: t,
          rate: dbRow.rate,
          asOfDate: dbRow.asOfDate,
          source: dbRow.source,
          fetchedAt: dbRow.fetchedAt.toISOString(),
          stale: true,
        };
      }

      if (live && !isEcbReferenceSource(live.source)) {
        writeMemory(f, t, live.rate, targetDate, targetDate, {
          source: FX_FALLBACK_SOURCE,
          stale: true,
        });
        return {
          fromCurrency: f,
          toCurrency: t,
          rate: live.rate,
          asOfDate: targetDate,
          source: FX_FALLBACK_SOURCE,
          fetchedAt: new Date().toISOString(),
          stale: true,
        };
      }
    }

    // Historical date: an older stored rate beats static env values (flagged stale).
    // Do not fetch or upsert live market data under a past date.
    if (dbRow) {
      writeMemory(f, t, dbRow.rate, dbRow.asOfDate, targetDate, {
        source: dbRow.source,
        stale: true,
      });
      return {
        fromCurrency: f,
        toCurrency: t,
        rate: dbRow.rate,
        asOfDate: dbRow.asOfDate,
        source: dbRow.source,
        fetchedAt: dbRow.fetchedAt.toISOString(),
        stale: true,
      };
    }

    const fb = fxStaticFallbackAllowed(f, t, targetDate, today)
      ? fallbackRate(f, t)
      : null;
    if (fb != null) {
      return {
        fromCurrency: f,
        toCurrency: t,
        rate: fb,
        asOfDate: targetDate,
        source: FX_FALLBACK_SOURCE,
        fetchedAt: new Date().toISOString(),
        stale: true,
      };
    }

    return {
      fromCurrency: f,
      toCurrency: t,
      rate: 1,
      asOfDate: targetDate,
      source: "missing",
      fetchedAt: new Date().toISOString(),
      stale: true,
    };
  }).finally(() => {
    inflightFxQuotes.delete(inflightKey);
  });

  inflightFxQuotes.set(inflightKey, work);
  return work;
}

export type FxRatesToBaseOptions = {
  /**
   * Drop static fallback rates. Display callers keep them (a missing key
   * would be read as 1). Persist paths (price apply, instrument stamp)
   * pass this so 0.92 / 95_000 is never written as a fresh mark.
   */
  bookableOnly?: boolean;
};

/** Batch-fetch FX rates to base for a set of currencies (avoids N+1). */
export async function getFxRatesToBase(
  currencies: string[],
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
  asOfDate?: string,
  options?: FxRatesToBaseOptions,
): Promise<Map<string, number>> {
  const base = normalizeCurrencyCode(baseCurrency);
  const unique = [
    ...new Set(
      currencies.map(normalizeCurrencyCode).filter((c) => c && c !== base),
    ),
  ];
  const map = new Map<string, number>();
  map.set(base, 1);

  await Promise.all(
    unique.map(async (currency) => {
      const quote = await getFxRateQuote(currency, base, asOfDate);
      // A missing rate is left out of the map — never stored as 1. Callers
      // that convert must treat an absent rate as "no conversion".
      if (quote.source === "missing") return;
      if (options?.bookableOnly && isNonBookableFxSource(quote.source)) return;
      if (!Number.isFinite(quote.rate) || quote.rate <= 0) return;
      map.set(currency, quote.rate);
    }),
  );

  return map;
}

export type FxMetadata = {
  baseCurrency: string;
  asOfDate: string;
  fetchedAt: string | null;
  stale: boolean;
  /**
   * Observation date of the ECB euro reference rate when any displayed rate
   * is one (daily statistic, not live); null otherwise.
   */
  referenceDate: string | null;
  rates: FxRateQuote[];
};

export async function getFxMetadata(
  baseCurrency: string = DEFAULT_PORTFOLIO_BASE,
): Promise<FxMetadata> {
  const base = normalizeCurrencyCode(baseCurrency);
  const pairs = ["EUR", "USD", "CAD", "GBP", "CHF", "BTC"].filter(
    (c) => c !== base,
  );
  const quotes = await Promise.all(
    pairs.map((from) => getFxRateQuote(from, base)),
  );

  const fetchedAt =
    quotes
      .map((q) => q.fetchedAt)
      .sort()
      .at(-1) ?? null;

  return {
    baseCurrency: base,
    asOfDate: todayBerlin(),
    fetchedAt,
    stale: quotes.some((q) => q.stale),
    referenceDate:
      quotes
        .filter((q) => isEcbReferenceSource(q.source))
        .map((q) => q.asOfDate)
        .sort()[0] ?? null,
    rates: quotes,
  };
}

export async function refreshFxRates(
  pairs: Array<{ from: string; to?: string }>,
  asOfDate?: string,
): Promise<number> {
  const date = asOfDate ?? todayBerlin();
  let refreshed = 0;

  for (const pair of pairs) {
    const to = normalizeCurrencyCode(pair.to ?? DEFAULT_PORTFOLIO_BASE);
    const from = normalizeCurrencyCode(pair.from);
    if (from === to) continue;

    const live = await fetchLiveRate(from, to);
    if (!live) continue;
    // Never save a static fallback as the day's rate (it would read as fresh
    // for 6 h and become the trade-date rate for imports).
    // The ECB daily reference rate is display-only: never persisted either.
    if (live.source === FX_FALLBACK_SOURCE) continue;
    if (isEcbReferenceSource(live.source)) continue;

    await upsertFxRate({
      fromCurrency: from,
      toCurrency: to,
      rate: live.rate,
      asOfDate: date,
      source: live.source,
    });
    writeMemory(from, to, live.rate, date, undefined, {
      source: live.source,
      stale: false,
    });
    refreshed += 1;
  }

  return refreshed;
}
