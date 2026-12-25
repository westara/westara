import "server-only";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import { SPARKLINE_POINTS } from "@/lib/captain/fleet/sparkline-shared";
import {
  COIN_PRICE_ASSET_CLASS,
  resolveSharedCoingeckoId,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  fetchPolygonDailyHistory,
  isPolygonRateLimitError,
} from "@/lib/captain/pricing/polygon-client";
import {
  listingDiffersFromHoldingSymbol,
  type PriceInstrumentRef,
  priceHistoryBookKeyStillInUse,
  priceHistoryStorageSymbol,
  resolveHistoryFetchSymbol,
  shouldSkipHistoryBackfill,
} from "@/lib/captain/pricing/price-lookup-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { stockQuoteTickerCandidates } from "@/lib/captain/pricing/pricing-ticker-shared";
import { isValidSharedPrice } from "@/lib/captain/pricing/shared-price-guard-shared";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
  XBT_REFERENCE_HISTORY_START,
} from "@/lib/captain/pricing/xbt-live-shared";
import { fetchYfinanceDailyHistory } from "@/lib/captain/pricing/yfinance-client";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import {
  type assetClassEnum,
  priceHistory,
  userInstruments,
} from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

const PRICING_FETCH_TIMEOUT_MS = 20_000;

type AssetClass = (typeof assetClassEnum.enumValues)[number];

const STOCK_CLASSES = new Set<AssetClass>(["us_equity", "eu_equity", "etf"]);
/** Momentum MACD needs 35 daily bars; fleet sparklines need SPARKLINE_POINTS. */
const MOMENTUM_MIN_HISTORY_DAYS = 35;
const BACKFILL_TARGET_DAYS = SPARKLINE_POINTS;
const TARGET_HISTORY_DAYS = 200;
/** ~2y trading days — keep in sync with POSITION_HISTORY_EXTEND_DAYS. */
const EXTEND_HISTORY_DAYS = 504;
const AV_DELAY_MS = 12_500;

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function num(value: string | number | null | undefined): number | null {
  if (value == null) return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function dec(value: number, scale = 6): string {
  return value.toFixed(scale);
}

function todayBerlin(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin",
  }).format(new Date());
}

/** Count bars stored under an explicit `price_history.symbol` (raw key). */
export async function countStoredPriceHistoryDays(
  symbol: string,
  assetClass: AssetClass,
): Promise<number> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(priceHistory)
      .where(
        and(
          eq(priceHistory.symbol, symbol),
          eq(priceHistory.assetClass, assetClass),
        ),
      );
    return row?.count ?? 0;
  });
}

/** Count the listing tape for this instrument — never the colliding book nickname. */
export async function countPriceHistoryDays(
  ref: PriceInstrumentRef,
): Promise<number> {
  return countStoredPriceHistoryDays(
    priceHistoryStorageSymbol(ref),
    ref.assetClass as AssetClass,
  );
}

/**
 * Batch-count stored history bars for many instruments in ONE `GROUP BY` query.
 * Keyed by `${ref.symbol}:${ref.assetClass}` matching caller lookup keys.
 */
export async function countPriceHistoryDaysBatch(
  refs: readonly PriceInstrumentRef[],
): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (refs.length === 0) return out;

  const storageByCallerKey = new Map<
    string,
    { storageSymbol: string; assetClass: AssetClass }
  >();
  const uniqueStorageSymbols = new Set<string>();
  for (const ref of refs) {
    const storageSymbol = priceHistoryStorageSymbol(ref);
    const assetClass = ref.assetClass as AssetClass;
    storageByCallerKey.set(`${ref.symbol}:${ref.assetClass}`, {
      storageSymbol,
      assetClass,
    });
    uniqueStorageSymbols.add(storageSymbol);
  }

  const countsByStorage = await withServiceDb(async (db) => {
    const rows = await db
      .select({
        symbol: priceHistory.symbol,
        assetClass: priceHistory.assetClass,
        count: sql<number>`count(*)::int`,
      })
      .from(priceHistory)
      .where(inArray(priceHistory.symbol, [...uniqueStorageSymbols]))
      .groupBy(priceHistory.symbol, priceHistory.assetClass);
    const map = new Map<string, number>();
    for (const row of rows) {
      map.set(`${row.symbol}:${row.assetClass}`, row.count);
    }
    return map;
  });

  for (const [callerKey, target] of storageByCallerKey) {
    out.set(
      callerKey,
      countsByStorage.get(`${target.storageSymbol}:${target.assetClass}`) ?? 0,
    );
  }
  return out;
}

export async function latestStoredPriceHistoryDate(
  symbol: string,
  assetClass: AssetClass,
): Promise<string | null> {
  return withServiceDb(async (db) => {
    const [row] = await db
      .select({ date: priceHistory.priceDate })
      .from(priceHistory)
      .where(
        and(
          eq(priceHistory.symbol, symbol),
          eq(priceHistory.assetClass, assetClass),
        ),
      )
      .orderBy(desc(priceHistory.priceDate))
      .limit(1);
    return row?.date ?? null;
  });
}

function optionalBar(value: number | undefined): string | null {
  return isValidSharedPrice(value) ? dec(value) : null;
}

/**
 * The only writer of shared price_history bars. A missing / 0 / negative /
 * NaN close is never written (never a "0" bar); bad open/high/low → null.
 * Returns false when the bar was skipped.
 */
export async function appendPriceHistoryBar(
  entry: {
    symbol: string;
    assetClass: AssetClass;
    priceDate: string;
    close: number;
    open?: number;
    high?: number;
    low?: number;
  },
  options?: { onConflict?: "update" | "ignore" },
): Promise<boolean> {
  if (!isValidSharedPrice(entry.close)) {
    logger.warn("pricing.price_history.invalid_bar_skipped", {
      symbol: entry.symbol,
      assetClass: entry.assetClass,
      priceDate: entry.priceDate,
    });
    return false;
  }
  const open = optionalBar(entry.open);
  const high = optionalBar(entry.high);
  const low = optionalBar(entry.low);
  const values = {
    symbol: entry.symbol,
    assetClass: entry.assetClass,
    priceDate: entry.priceDate,
    close: dec(entry.close),
    open,
    high,
    low,
  };
  const conflictTarget = [
    priceHistory.symbol,
    priceHistory.assetClass,
    priceHistory.priceDate,
  ] as const;
  if (options?.onConflict === "ignore") {
    const inserted = await withOwnerDb((db) =>
      db
        .insert(priceHistory)
        .values(values)
        .onConflictDoNothing({ target: [...conflictTarget] })
        .returning({ id: priceHistory.id }),
    );
    return inserted.length > 0;
  }
  await withOwnerDb((db) =>
    db
      .insert(priceHistory)
      .values(values)
      .onConflictDoUpdate({
        target: [...conflictTarget],
        set: {
          close: dec(entry.close),
          open,
          high,
          low,
        },
      }),
  );
  return true;
}

async function fetchAlphaVantageDaily(
  symbol: string,
  apiKey: string,
  maxDays = TARGET_HISTORY_DAYS,
): Promise<Array<{ date: string; close: number }>> {
  if (!apiKey) return [];

  const url = new URL("https://www.alphavantage.co/query");
  url.searchParams.set("function", "TIME_SERIES_DAILY_ADJUSTED");
  url.searchParams.set("symbol", symbol);
  url.searchParams.set("outputsize", "full");
  url.searchParams.set("apikey", apiKey);

  const res = await fetch(url, {
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    "Time Series (Daily)"?: Record<
      string,
      { "4. close"?: string; "5. adjusted close"?: string }
    >;
    Note?: string;
    Information?: string;
  };

  if (data.Note || data.Information) return [];

  const series = data["Time Series (Daily)"];
  if (!series) return [];

  return Object.entries(series)
    .map(([date, bar]) => ({
      date,
      close: num(bar["5. adjusted close"]) ?? num(bar["4. close"]) ?? 0,
    }))
    .filter((b) => b.close > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-maxDays);
}

/**
 * Shared coin history is keyed by symbol, so it may only be fetched with the
 * server allowlist id for that symbol. Before: a `securities` lookup and then
 * the lower-cased ticker as a guessed id ("atom" is not Cosmos).
 */
export async function fetchCoinGeckoHistory(
  symbol: string,
  maxDays = TARGET_HISTORY_DAYS,
): Promise<Array<{ date: string; close: number }>> {
  const id = resolveSharedCoingeckoId(symbol);
  if (!id) return [];

  const url = new URL(
    `https://api.coingecko.com/api/v3/coins/${id}/market_chart`,
  );
  url.searchParams.set("vs_currency", "eur");
  url.searchParams.set("days", String(maxDays));

  const headers: HeadersInit = {};
  const apiKey = process.env.COINGECKO_API_KEY;
  if (apiKey) headers["x-cg-demo-api-key"] = apiKey;

  const res = await fetch(url, {
    headers,
    next: { revalidate: 0 },
    signal: AbortSignal.timeout(PRICING_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];

  const data = (await res.json()) as {
    prices?: Array<[number, number]>;
  };

  const byDate = new Map<string, number>();
  for (const [ts, price] of data.prices ?? []) {
    if (!isValidSharedPrice(price)) continue;
    const date = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
    }).format(new Date(ts));
    byDate.set(date, price);
  }

  return [...byDate.entries()]
    .map(([date, close]) => ({ date, close }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type SeedPriceHistoryInstrument = PriceInstrumentRef & {
  assetClass: AssetClass;
};

type StockHistoryFetchState = {
  polygonRateLimited: boolean;
};

/** Slack for holidays so a 504-day ask does not reject a 498-bar tape. */
export function vendorHistoryMeetsTarget(
  barCount: number,
  targetDays: number,
): boolean {
  return barCount >= Math.max(1, targetDays - 10);
}

function vendorHistorySource(
  source: string,
  barCount: number,
  targetDays: number,
): string {
  return vendorHistoryMeetsTarget(barCount, targetDays)
    ? source
    : `${source}_partial`;
}

export async function fetchStockDailyHistory(
  instrument: SeedPriceHistoryInstrument,
  creds?: ResolvedPricingCredentials,
  state?: StockHistoryFetchState,
  maxDays = TARGET_HISTORY_DAYS,
): Promise<{ bars: Array<{ date: string; close: number }>; source: string }> {
  const routes = stockQuoteTickerCandidates(instrument);
  let best: { bars: Array<{ date: string; close: number }>; source: string } = {
    bars: [],
    source: "none",
  };

  const consider = (
    bars: Array<{ date: string; close: number }>,
    source: string,
  ) => {
    if (bars.length <= best.bars.length) return;
    best = { bars, source: vendorHistorySource(source, bars.length, maxDays) };
  };

  if (creds?.polygonApiKey && !state?.polygonRateLimited) {
    try {
      const bars = await fetchPolygonDailyHistory(
        routes.polygon,
        creds.polygonApiKey,
        maxDays,
      );
      if (vendorHistoryMeetsTarget(bars.length, maxDays)) {
        return { bars, source: "polygon" };
      }
      if (bars.length >= MOMENTUM_MIN_HISTORY_DAYS) {
        consider(bars, "polygon");
      }
    } catch (err) {
      if (isPolygonRateLimitError(err)) {
        if (state) state.polygonRateLimited = true;
      } else {
        throw err;
      }
    }
  }

  const yahooBars = await fetchYfinanceDailyHistory(routes.yfinance, maxDays);
  if (vendorHistoryMeetsTarget(yahooBars.length, maxDays)) {
    return { bars: yahooBars, source: "yfinance" };
  }
  if (yahooBars.length >= MOMENTUM_MIN_HISTORY_DAYS) {
    consider(yahooBars, "yfinance");
  }

  const avKey = creds?.alphaVantageApiKey;
  if (avKey) {
    const fetchSymbol = resolveHistoryFetchSymbol(instrument);
    const bars = await fetchAlphaVantageDaily(fetchSymbol, avKey, maxDays);
    await sleep(AV_DELAY_MS);
    if (vendorHistoryMeetsTarget(bars.length, maxDays)) {
      return { bars, source: "alpha_vantage" };
    }
    if (
      bars.length >= MOMENTUM_MIN_HISTORY_DAYS ||
      bars.length > best.bars.length
    ) {
      consider(bars, "alpha_vantage");
    }
  }

  return best;
}

export type SeedPriceHistorySymbolOptions = {
  creds?: ResolvedPricingCredentials;
  state?: StockHistoryFetchState;
  /** Skip only when stored days already meet this target (default: sparkline 126). */
  targetDays?: number;
  /**
   * When true, a fresh short tape still extends to `targetDays`.
   * Default false keeps GET/cron from hitting vendors after 126 bars.
   */
  requireFullTarget?: boolean;
};

async function instrumentsSharingBookSymbol(
  bookSymbol: string,
  assetClass: string,
): Promise<PriceInstrumentRef[]> {
  return withOwnerDb(async (db) =>
    db
      .select({
        symbol: userInstruments.symbol,
        assetClass: userInstruments.assetClass,
        pricingTicker: userInstruments.pricingTicker,
      })
      .from(userInstruments)
      .where(
        and(
          eq(userInstruments.symbol, bookSymbol),
          sql`${userInstruments.assetClass} = ${assetClass}`,
        ),
      ),
  );
}

export async function deleteBookSymbolHistoryWhenListingDiffers(
  instrument: PriceInstrumentRef,
): Promise<number> {
  if (!listingDiffersFromHoldingSymbol(instrument)) return 0;
  const bookSymbol = instrument.symbol.trim();
  const assetClass = instrument.assetClass;
  const peers = await instrumentsSharingBookSymbol(bookSymbol, assetClass);
  if (priceHistoryBookKeyStillInUse(peers, bookSymbol, assetClass)) {
    return 0;
  }
  return withOwnerDb(async (db) => {
    const deleted = await db
      .delete(priceHistory)
      .where(
        and(
          eq(priceHistory.symbol, bookSymbol),
          sql`${priceHistory.assetClass} = ${assetClass}`,
        ),
      )
      .returning({ id: priceHistory.id });
    return deleted.length;
  });
}

export async function seedPriceHistoryForSymbol(
  instrument: SeedPriceHistoryInstrument,
  options?: SeedPriceHistorySymbolOptions,
): Promise<{ inserted: number; source: string }> {
  const { assetClass } = instrument;
  const storageSymbol = priceHistoryStorageSymbol(instrument);
  // BTCB2 is the xbt.live tape, not a CoinGecko series.
  if (isXbtForkSymbol(storageSymbol)) {
    return { inserted: 0, source: "xbt.live" };
  }
  const existing = await countPriceHistoryDays(instrument);
  const lastBarDate = await latestStoredPriceHistoryDate(
    storageSymbol,
    assetClass,
  );
  const targetDays = options?.targetDays ?? BACKFILL_TARGET_DAYS;
  const fetchDays = Math.max(targetDays, TARGET_HISTORY_DAYS);
  if (options?.requireFullTarget) {
    if (existing >= targetDays) {
      return { inserted: 0, source: "cache" };
    }
  } else if (
    shouldSkipHistoryBackfill({
      existingDays: existing,
      lastBarDate,
      today: todayBerlin(),
      targetDays,
      minUsefulDays: MOMENTUM_MIN_HISTORY_DAYS,
    })
  ) {
    return { inserted: 0, source: "cache" };
  }

  let bars: Array<{ date: string; close: number }> = [];
  let source = "none";

  if (STOCK_CLASSES.has(assetClass)) {
    const stock = await fetchStockDailyHistory(
      instrument,
      options?.creds,
      options?.state,
      fetchDays,
    );
    bars = stock.bars;
    source = stock.source;
  } else if (assetClass === "bitcoin") {
    bars = await fetchCoinGeckoHistory(
      resolveHistoryFetchSymbol(instrument),
      fetchDays,
    );
    source = bars.length ? "coingecko" : "none";
  }

  if (!bars.length) {
    return { inserted: 0, source: "none" };
  }

  let inserted = 0;
  for (const bar of bars) {
    const written = await appendPriceHistoryBar({
      symbol: storageSymbol,
      assetClass,
      priceDate: bar.date,
      close: bar.close,
    });
    if (written) inserted += 1;
  }

  return {
    inserted,
    source: inserted > 0 ? source : "none",
  };
}

/**
 * Lengthen a stored tape toward ~2y. Does not run on ordinary sheet GET —
 * callers must opt in. Listing-keyed; heals a book-symbol poison first.
 */
export async function extendPriceHistoryForSymbol(
  instrument: SeedPriceHistoryInstrument,
  options?: SeedPriceHistorySymbolOptions,
): Promise<{ inserted: number; source: string; purgedBookRows: number }> {
  const purgedBookRows =
    await deleteBookSymbolHistoryWhenListingDiffers(instrument);
  const seeded = await seedPriceHistoryForSymbol(instrument, {
    ...options,
    targetDays: EXTEND_HISTORY_DAYS,
    requireFullTarget: true,
  });
  return { ...seeded, purgedBookRows };
}

/** Drop a poisoned book-symbol series, then backfill the listing tape. */
export async function ensurePriceHistoryForSymbol(
  instrument: SeedPriceHistoryInstrument,
  options?: SeedPriceHistorySymbolOptions,
): Promise<{ inserted: number; source: string; purgedBookRows: number }> {
  const purgedBookRows =
    await deleteBookSymbolHistoryWhenListingDiffers(instrument);
  const seeded = await seedPriceHistoryForSymbol(instrument, options);
  return { ...seeded, purgedBookRows };
}

export type SeedPriceHistoryOptions = {
  /** Max symbols to backfill per run (AV rate limit). Default: unlimited. */
  maxSeeds?: number;
  /** Skip Alpha Vantage backfill for stocks (cron-safe). */
  skipStockAv?: boolean;
  creds?: ResolvedPricingCredentials;
};

function seedPriority(instrument: SeedPriceHistoryInstrument): number {
  if (STOCK_CLASSES.has(instrument.assetClass)) return 0;
  if (instrument.assetClass === "bitcoin") return 1;
  return 2;
}

export async function seedPriceHistoryForSymbols(
  instruments: SeedPriceHistoryInstrument[],
  options?: SeedPriceHistoryOptions,
): Promise<{ seeded: number; skipped: number; failed: number }> {
  let seeded = 0;
  let skipped = 0;
  let failed = 0;
  const maxSeeds = options?.maxSeeds ?? Number.POSITIVE_INFINITY;

  const seen = new Set<string>();
  const queue: Array<{
    instrument: SeedPriceHistoryInstrument;
    historyDays: number;
  }> = [];

  for (const instrument of instruments) {
    const key = `${priceHistoryStorageSymbol(instrument)}:${instrument.assetClass}`;
    if (seen.has(key)) continue;
    seen.add(key);

    if (isXbtForkSymbol(priceHistoryStorageSymbol(instrument))) {
      skipped++;
      continue;
    }

    const historyDays = await countPriceHistoryDays(instrument);
    queue.push({ instrument, historyDays });
  }

  queue.sort((a, b) => {
    const aReady = a.historyDays >= BACKFILL_TARGET_DAYS;
    const bReady = b.historyDays >= BACKFILL_TARGET_DAYS;
    if (aReady !== bReady) return aReady ? 1 : -1;
    if (a.historyDays !== b.historyDays) return a.historyDays - b.historyDays;
    return (
      seedPriority(a.instrument) - seedPriority(b.instrument) ||
      a.instrument.symbol.localeCompare(b.instrument.symbol)
    );
  });

  const stockHistoryState: StockHistoryFetchState = {
    polygonRateLimited: false,
  };

  for (const { instrument, historyDays } of queue) {
    if (seeded >= maxSeeds) break;

    if (historyDays >= BACKFILL_TARGET_DAYS) {
      skipped++;
      continue;
    }

    if (options?.skipStockAv && STOCK_CLASSES.has(instrument.assetClass)) {
      skipped++;
      continue;
    }

    try {
      const result = await seedPriceHistoryForSymbol(instrument, {
        creds: options?.creds,
        state: stockHistoryState,
      });
      if (result.source === "cache" || result.source === "xbt.live") skipped++;
      else if (result.inserted > 0) seeded++;
      else failed++;
    } catch {
      failed++;
    }
  }

  return { seeded, skipped, failed };
}

export type ConflictingBookSymbolHistory = {
  symbol: string;
  assetClass: AssetClass;
  pricingTicker: string;
  bookHistoryDays: number;
  listingHistoryDays: number;
  /** Another instrument still stores history under the book nickname. */
  bookKeyStillInUse: boolean;
};

/** Book-symbol tapes that must not be read once a different listing is set. */
export async function listConflictingBookSymbolHistory(): Promise<
  ConflictingBookSymbolHistory[]
> {
  const listings = await withOwnerDb(async (db) =>
    db
      .select({
        symbol: userInstruments.symbol,
        assetClass: userInstruments.assetClass,
        pricingTicker: userInstruments.pricingTicker,
      })
      .from(userInstruments),
  );

  const seen = new Set<string>();
  const out: ConflictingBookSymbolHistory[] = [];
  for (const row of listings) {
    const ref = {
      symbol: row.symbol,
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker,
    };
    if (!listingDiffersFromHoldingSymbol(ref)) continue;
    const key = `${row.symbol}:${row.assetClass}:${row.pricingTicker}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const [bookHistoryDays, listingHistoryDays] = await Promise.all([
      countStoredPriceHistoryDays(row.symbol, row.assetClass),
      countStoredPriceHistoryDays(row.pricingTicker, row.assetClass),
    ]);
    out.push({
      symbol: row.symbol,
      assetClass: row.assetClass,
      pricingTicker: row.pricingTicker,
      bookHistoryDays,
      listingHistoryDays,
      bookKeyStillInUse: priceHistoryBookKeyStillInUse(
        listings,
        row.symbol,
        row.assetClass,
      ),
    });
  }
  return out;
}

/**
 * Insert one shared bar. A day that is already stored stays as it was.
 * The insert does not update, so a concurrent writer cannot revise it.
 */
export async function appendPriceHistoryBarIfAbsent(entry: {
  symbol: string;
  assetClass: AssetClass;
  priceDate: string;
  close: number;
}): Promise<boolean> {
  return appendPriceHistoryBar(entry, { onConflict: "ignore" });
}

/**
 * Fill missing BTCB2 reference days. Each close is that day's USD reference
 * times the same USD→EUR rate. A day already stored is left alone.
 */
export async function appendXbtReferenceSeriesIfAbsent(
  days: readonly { date: string; priceUsd: number }[],
  usdEur: number,
): Promise<number> {
  if (!isValidSharedPrice(usdEur)) return 0;
  let inserted = 0;
  for (const day of days) {
    if (day.date < XBT_REFERENCE_HISTORY_START) continue;
    const wrote = await appendPriceHistoryBarIfAbsent({
      symbol: XBT_FORK_BOOK_SYMBOL,
      assetClass: COIN_PRICE_ASSET_CLASS,
      priceDate: day.date,
      close: day.priceUsd * usdEur,
    });
    if (wrote) inserted += 1;
  }
  return inserted;
}

/** Record today's close from a live quote (called after price refresh). */
export async function recordTodayClose(
  instrument: PriceInstrumentRef,
  close: number,
) {
  await appendPriceHistoryBar({
    symbol: priceHistoryStorageSymbol(instrument),
    assetClass: instrument.assetClass as AssetClass,
    priceDate: todayBerlin(),
    close,
  });
}

/** CoinGecko demo API: stay well under 30 calls / minute. */
const COIN_REVERIFY_DELAY_MS = 2_500;
/** Upper bound per run (the backfill cron has a 300 s budget). */
export const COIN_HISTORY_REVERIFY_MAX_PER_RUN = 30;
const COIN_REVERIFY_DAY_MS = 86_400_000;

/**
 * Default cursor for one daily reverify. Each UTC day advances a full window,
 * so a book larger than `max` is paged instead of rotating one name per day.
 * A caller may still pass `startIndex` to pin a test or resume a known offset.
 */
export function coinHistoryReverifyStart(nowMs: number, max: number): number {
  const day = Math.floor(nowMs / COIN_REVERIFY_DAY_MS);
  const window = Math.max(1, Math.floor(max));
  return day * window;
}

/**
 * Allowlisted symbols for one reverify run. The window starts at
 * `startIndex` and wraps, so a later run is not stuck on the same first
 * names. `skipped` is how many allowlisted symbols this run did not fetch.
 */
export function reverifyCoinHistoryWindow(
  symbols: readonly string[],
  max: number,
  startIndex = 0,
): { symbols: string[]; nextIndex: number; skipped: number } {
  const unique = [...new Set(symbols.map((s) => s.trim()).filter(Boolean))]
    .filter((symbol) => resolveSharedCoingeckoId(symbol) != null)
    .sort();
  if (!unique.length || max <= 0) {
    return { symbols: [], nextIndex: 0, skipped: 0 };
  }
  const start = ((startIndex % unique.length) + unique.length) % unique.length;
  const count = Math.min(max, unique.length);
  const window: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const symbol = unique[(start + i) % unique.length];
    if (symbol) window.push(symbol);
  }
  const skipped = Math.max(0, unique.length - count);
  return {
    symbols: window,
    nextIndex: skipped === 0 ? 0 : (start + count) % unique.length,
    skipped,
  };
}

/**
 * S0 cleanup for shared coin history. Bars have no source column, and the
 * backfill skips a key once it has enough days, so a bar written from a
 * household's own id (or the old guessed id) was never rewritten. Each run
 * re-fetches one window of allowlisted tapes (see {@link reverifyCoinHistoryWindow}).
 * Symbols without an allowlist id are not re-fetched. Unverified CoinGecko
 * tapes are deleted; the BTCB2 xbt.live tape is kept
 * (see {@link purgeUnverifiedCoinHistory}).
 */
export async function reverifySharedCoinHistory(
  symbols: readonly string[],
  options?: { maxSymbols?: number; delayMs?: number; startIndex?: number },
): Promise<{
  reverified: number;
  bars: number;
  skipped: number;
  nextIndex: number;
}> {
  const max = options?.maxSymbols ?? COIN_HISTORY_REVERIFY_MAX_PER_RUN;
  const delayMs = options?.delayMs ?? COIN_REVERIFY_DELAY_MS;
  const startIndex =
    options?.startIndex ?? coinHistoryReverifyStart(Date.now(), max);
  const window = reverifyCoinHistoryWindow(symbols, max, startIndex);
  let reverified = 0;
  let bars = 0;
  for (const [index, symbol] of window.symbols.entries()) {
    try {
      const tape = await fetchCoinGeckoHistory(symbol, TARGET_HISTORY_DAYS);
      let written = 0;
      for (const bar of tape) {
        if (
          await appendPriceHistoryBar({
            symbol,
            assetClass: "bitcoin",
            priceDate: bar.date,
            close: bar.close,
          })
        ) {
          written += 1;
        }
      }
      if (written > 0) reverified += 1;
      bars += written;
    } catch (err) {
      logger.warn("pricing.price_history.coin_reverify_failed", {
        symbol,
        message: err instanceof Error ? err.message : String(err),
      });
    }
    if (delayMs > 0 && index < window.symbols.length - 1) {
      await sleep(delayMs);
    }
  }
  return {
    reverified,
    bars,
    skipped: window.skipped,
    nextIndex: window.nextIndex,
  };
}

/**
 * Shared `bitcoin` tapes with no CoinGecko allowlist id are unverified.
 * BTCB2 is the xbt.live reference tape and stays.
 */
export function isUnverifiedCoinHistorySymbol(symbol: string): boolean {
  if (isXbtForkSymbol(symbol)) return false;
  return resolveSharedCoingeckoId(symbol) == null;
}

/**
 * S0 cleanup: delete shared coin history (`asset_class = bitcoin`) for symbols
 * that no allowlist id backs. Those bars can only have come from a household's
 * own CoinGecko id or the old guessed id. The BTCB2 xbt.live tape is kept.
 */
export async function purgeUnverifiedCoinHistory(): Promise<number> {
  return withOwnerDb(async (db) => {
    const rows = await db
      .selectDistinct({ symbol: priceHistory.symbol })
      .from(priceHistory)
      .where(eq(priceHistory.assetClass, "bitcoin"));
    const symbols = rows
      .map((r) => r.symbol)
      .filter((symbol) => isUnverifiedCoinHistorySymbol(symbol));
    if (!symbols.length) return 0;
    const removed = await db
      .delete(priceHistory)
      .where(
        and(
          eq(priceHistory.assetClass, "bitcoin"),
          inArray(priceHistory.symbol, symbols),
        ),
      )
      .returning({ id: priceHistory.id });
    logger.info("pricing.price_history.unverified_coin_history_deleted", {
      deleted: removed.length,
      symbols,
    });
    return removed.length;
  });
}
