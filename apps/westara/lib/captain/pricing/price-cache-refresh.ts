import "server-only";

import { inArray } from "drizzle-orm";
import { getFxRateQuote } from "@/lib/captain/fx/fx-service";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import { fetchCoinGeckoPrices } from "@/lib/captain/pricing/coingecko-client";
import {
  COIN_PRICE_ASSET_CLASS,
  coingeckoSourceTag,
  isCoingeckoSourcedRow,
  isVerifiedSharedCoinRow,
  type PricingRefreshPlan,
  resolveSharedCoingeckoId,
  sharedStockFetchIdentity,
} from "@/lib/captain/pricing/crypto-pricing-route-shared";
import { quoteUsedFallbackUsdRate } from "@/lib/captain/pricing/price-cache-source-shared";
import {
  appendPriceHistoryBarIfAbsent,
  appendXbtReferenceSeriesIfAbsent,
  countStoredPriceHistoryDays,
} from "@/lib/captain/pricing/price-history-service";
import { avgCostBaseForCacheGuard } from "@/lib/captain/pricing/price-mark-plausibility-shared";
import { resolveUsdEurForRefresh } from "@/lib/captain/pricing/price-service-fx";
import {
  type AssetClass,
  AV_DELAY_MS,
  dec,
  num,
  STOCK_ASSET_CLASSES,
  type SymbolKey,
  sleep,
  symbolKey,
} from "@/lib/captain/pricing/price-service-shared";
import {
  isPriceCacheFreshForRefresh,
  isPriceMarkWithinAttention,
} from "@/lib/captain/pricing/price-ttl-shared";
import type { ResolvedPricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import {
  decideSharedPriceWrite,
  isValidSharedPrice,
} from "@/lib/captain/pricing/shared-price-guard-shared";
import { fetchRoutedStockQuoteEur } from "@/lib/captain/pricing/stock-quote-router";
import { fetchXbtDailyReferenceSeries } from "@/lib/captain/pricing/xbt-live-client";
import { fetchGuardedXbtLiveEurMark } from "@/lib/captain/pricing/xbt-live-mark";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
  XBT_LIVE_SOURCE,
  xbtReferenceHistoryNeedsBackfill,
} from "@/lib/captain/pricing/xbt-live-shared";
import { type CaptainDb, withOwnerDb } from "@/lib/db";
import { assetClassForDbWrite } from "@/lib/db/asset-class-compat";
import { priceCache } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

export function isUsableCachedQuote(
  row: typeof priceCache.$inferSelect | undefined,
): boolean {
  if (!row) return false;
  const price = num(row.price);
  if (price == null || price <= 0) return false;
  return isPriceMarkWithinAttention(row.fetchedAt);
}

export function isUntrustedStockCacheRow(
  key: SymbolKey,
  row: typeof priceCache.$inferSelect,
): boolean {
  return STOCK_ASSET_CLASSES.has(key.assetClass) && isCoingeckoSourcedRow(row);
}

/**
 * Existing shared row that may stand in when a fetch fails: usable, and for a
 * coin key tagged with the allowlist id (an untagged row may be poisoned).
 */
export function usableSharedRow(
  key: SymbolKey,
  row: typeof priceCache.$inferSelect | undefined,
): typeof priceCache.$inferSelect | undefined {
  if (!row || !isUsableCachedQuote(row)) return undefined;
  if (
    key.assetClass === COIN_PRICE_ASSET_CLASS &&
    !isVerifiedSharedCoinRow(row, key.symbol)
  ) {
    return undefined;
  }
  return row;
}

/**
 * The only writer of shared price_cache rows in this module. Last line of the
 * guard: a missing / 0 / negative / NaN price is never written (no "0" mark).
 */
export async function upsertPriceCache(entry: {
  symbol: string;
  assetClass: AssetClass;
  price: number;
  currency: "EUR" | "USD";
  changePct: number | null;
  source: string;
  /** When the listing last traded. Leave out when the vendor does not say. */
  marketTime?: Date | null;
}): Promise<boolean> {
  if (!isValidSharedPrice(entry.price)) {
    logger.warn("prices.refresh.invalid_shared_mark_skipped", {
      symbol: entry.symbol,
      assetClass: entry.assetClass,
      price: Number.isNaN(entry.price) ? "NaN" : entry.price,
    });
    return false;
  }
  await withOwnerDb(async (db) => {
    const assetClass = await assetClassForDbWrite(db, entry.assetClass);
    await db
      .insert(priceCache)
      .values({
        symbol: entry.symbol,
        assetClass,
        price: dec(entry.price),
        currency: entry.currency,
        changePct: entry.changePct != null ? dec(entry.changePct, 4) : null,
        source: entry.source,
        marketTime: entry.marketTime ?? null,
        fetchedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [priceCache.symbol, priceCache.assetClass],
        set: {
          price: dec(entry.price),
          currency: entry.currency,
          changePct: entry.changePct != null ? dec(entry.changePct, 4) : null,
          source: entry.source,
          marketTime: entry.marketTime ?? null,
          fetchedAt: new Date(),
        },
      });
  });
  return true;
}

export type InstrumentQuoteHints = {
  pricingTicker?: string | null;
  coingeckoId?: string | null;
  /** Instrument / holding display name for wrong-company soft checks. */
  name?: string | null;
  /**
   * First positive avg cost converted to portfolio base (EUR).
   * Used only when writing global price_cache (EUR marks).
   */
  avgCostBase?: number | null;
};

/**
 * Quote hints per refresh key, with avg cost converted to `guardCurrency`.
 * The cost is dropped when FX is missing, so native USD/JPY is never compared
 * as if it were already in the guard currency.
 */
export async function buildQuoteHintsFromPlan(
  plan: PricingRefreshPlan,
  guardCurrency: string,
): Promise<Map<string, InstrumentQuoteHints>> {
  const guard = guardCurrency.trim().toUpperCase() || DEFAULT_PORTFOLIO_BASE;
  const fxMetaByCcy = new Map<string, { rate: number; trusted: boolean }>();
  fxMetaByCcy.set(guard, { rate: 1, trusted: true });
  const currencies = new Set<string>();
  for (const hint of plan.hintsByKey.values()) {
    const ccy = hint.avgCostCurrency;
    if (hint.avgCostNative != null && ccy && ccy !== guard) currencies.add(ccy);
  }
  await Promise.all(
    [...currencies].map(async (ccy) => {
      const quote = await getFxRateQuote(ccy, guard);
      fxMetaByCcy.set(ccy, {
        rate: quote.rate,
        trusted: quote.source !== "missing" && quote.rate > 0,
      });
    }),
  );

  const out = new Map<string, InstrumentQuoteHints>();
  for (const [key, hint] of plan.hintsByKey) {
    const ccy = hint.avgCostCurrency ?? guard;
    const fxMeta = fxMetaByCcy.get(ccy);
    out.set(key, {
      pricingTicker: hint.pricingTicker,
      coingeckoId: hint.coingeckoId,
      name: hint.name,
      avgCostBase: avgCostBaseForCacheGuard({
        avgCostNative: hint.avgCostNative,
        holdingCurrency: ccy,
        baseCurrency: guard,
        fxRateToBase: fxMeta?.rate,
        fxTrusted: fxMeta?.trusted ?? false,
      }),
    });
  }
  return out;
}

export async function refreshPriceCacheForSymbols(
  db: CaptainDb,
  keys: SymbolKey[],
  creds: ResolvedPricingCredentials,
  // Kept for callers; shared fetches deliberately ignore household hints
  // (coins use the allowlist id, stocks `sharedStockFetchIdentity(key)`).
  _instrumentByKey?: Map<string, InstrumentQuoteHints>,
): Promise<{
  fetched: number;
  cached: number;
  failed: number;
  errors: string[];
  /** Failed shared keys (`SYMBOL:class`), sorted; no household data. */
  failedSymbols: string[];
}> {
  const unique = new Map<string, SymbolKey>();
  for (const key of keys) {
    if (key.assetClass === "cash" || key.assetClass === "other") continue;
    unique.set(symbolKey(key), key);
  }

  if (!unique.size) {
    return { fetched: 0, cached: 0, failed: 0, errors: [], failedSymbols: [] };
  }

  const symbols = [...unique.values()];
  const existing = await db
    .select()
    .from(priceCache)
    .where(
      inArray(
        priceCache.symbol,
        symbols.map((s) => s.symbol),
      ),
    );

  const existingMap = new Map(
    existing.map((row) => [
      symbolKey({
        symbol: row.symbol,
        assetClass: row.assetClass as AssetClass,
      }),
      row,
    ]),
  );

  const stale: SymbolKey[] = [];
  let cached = 0;

  for (const key of symbols) {
    const row = existingMap.get(symbolKey(key));
    // A CoinGecko mark under a stock key (LTC Properties holding the Litecoin
    // price) is never fresh: refetch it on the stock path.
    // A coin row without the allowlist tag (written before the tag, maybe
    // from a household's own id) is never fresh: refetch and overwrite it.
    // Skip uses the 25 min refresh TTL, not the 30 min Live band. A row
    // written at :00:40 is still Live at the :30:10 check; skipping it there
    // leaves the mark Stale until the tick after that.
    if (
      row &&
      isPriceCacheFreshForRefresh(row.fetchedAt) &&
      !isUntrustedStockCacheRow(key, row) &&
      (key.assetClass !== COIN_PRICE_ASSET_CLASS ||
        isVerifiedSharedCoinRow(row, key.symbol))
    ) {
      cached += 1;
    } else {
      stale.push(key);
    }
  }

  const errors: string[] = [];
  let fetched = 0;
  let failed = 0;
  const failedKeys = new Set<string>();

  // Route by class, never by bare symbol: only coin keys (`bitcoin`) go to
  // CoinGecko, and only with the server allowlist id for the key's symbol.
  // A household's own id (hint or instrument) never decides a shared row.
  // BTCB2 is the BLAKE2b coin: it leaves this list before CoinGecko.
  const xbtStale = stale.filter((s) => isXbtForkSymbol(s.symbol));
  const xbtKeyIds = new Set(xbtStale.map((s) => symbolKey(s)));
  const coinCandidates = stale.filter(
    (s) =>
      s.assetClass === COIN_PRICE_ASSET_CLASS && !xbtKeyIds.has(symbolKey(s)),
  );
  const coingeckoIds = new Map<string, string>();
  const bitcoinStale: SymbolKey[] = [];
  for (const key of coinCandidates) {
    const id = resolveSharedCoingeckoId(key.symbol);
    if (!id) {
      // Not on the allowlist: no shared quote ("price unavailable" unless the
      // household prices it from its own id, outside the shared tables).
      failed += 1;
      failedKeys.add(symbolKey(key));
      errors.push(`CoinGecko: no verified id for ${key.symbol}`);
      continue;
    }
    coingeckoIds.set(key.symbol, id);
    bitcoinStale.push(key);
  }
  const stockStale = stale.filter(
    (s) =>
      STOCK_ASSET_CLASSES.has(s.assetClass) && !xbtKeyIds.has(symbolKey(s)),
  );

  if (xbtStale.length) {
    const bookKey: SymbolKey = {
      symbol: XBT_FORK_BOOK_SYMBOL,
      assetClass: COIN_PRICE_ASSET_CLASS,
    };
    const existingRow =
      existingMap.get(symbolKey(bookKey)) ??
      existingMap.get(symbolKey(xbtStale[0] as SymbolKey));
    const quoted = await fetchGuardedXbtLiveEurMark({
      existing: existingRow ?? null,
    });
    if (quoted.status !== "write") {
      if (quoted.status === "rejected") {
        logger.warn("prices.refresh.shared_mark_rejected", {
          symbol: XBT_FORK_BOOK_SYMBOL,
          assetClass: COIN_PRICE_ASSET_CLASS,
          reason: quoted.reason,
          nextPrice: quoted.priceEur,
          previousPrice: quoted.previousPrice,
        });
      }
      for (const key of xbtStale) {
        if (usableSharedRow(bookKey, existingRow)) {
          cached += 1;
          continue;
        }
        failed += 1;
        failedKeys.add(symbolKey(key));
        errors.push(
          quoted.status === "missing_fx"
            ? `No real USD/EUR rate for ${XBT_FORK_BOOK_SYMBOL}`
            : quoted.status === "rejected"
              ? `Implausible xbt.live mark for ${XBT_FORK_BOOK_SYMBOL} (${quoted.priceEur})`
              : `xbt.live: no daily reference for ${XBT_FORK_BOOK_SYMBOL}`,
        );
      }
    } else {
      const written = await upsertPriceCache({
        symbol: XBT_FORK_BOOK_SYMBOL,
        assetClass: COIN_PRICE_ASSET_CLASS,
        price: quoted.priceEur,
        currency: "EUR",
        changePct: null,
        source: XBT_LIVE_SOURCE,
      });
      if (!written) {
        for (const key of xbtStale) {
          failed += 1;
          failedKeys.add(symbolKey(key));
          errors.push(`Invalid quote for ${XBT_FORK_BOOK_SYMBOL}`);
        }
      } else {
        fetched += 1;
        await appendPriceHistoryBarIfAbsent({
          symbol: XBT_FORK_BOOK_SYMBOL,
          assetClass: COIN_PRICE_ASSET_CLASS,
          priceDate: quoted.referenceDate,
          close: quoted.priceEur,
        });
        const storedXbtDays = await countStoredPriceHistoryDays(
          XBT_FORK_BOOK_SYMBOL,
          COIN_PRICE_ASSET_CLASS,
        );
        if (
          xbtReferenceHistoryNeedsBackfill(storedXbtDays, quoted.referenceDate)
        ) {
          const series = await fetchXbtDailyReferenceSeries();
          const inserted = await appendXbtReferenceSeriesIfAbsent(
            series,
            quoted.usdEur,
          );
          if (inserted > 0) {
            logger.info("prices.refresh.xbt_reference_history_backfill", {
              inserted,
            });
          }
        }
      }
    }
  }

  if (bitcoinStale.length) {
    try {
      const quotes = await fetchCoinGeckoPrices(
        bitcoinStale.map((s) => s.symbol),
        creds.coingeckoApiKey,
        coingeckoIds,
      );

      for (const key of bitcoinStale) {
        const quote = quotes.get(key.symbol);
        const existingRow = existingMap.get(symbolKey(key));
        const id = coingeckoIds.get(key.symbol) as string;
        const tag = coingeckoSourceTag(id);
        const decision = quote
          ? decideSharedPriceWrite({
              nextPrice: quote.priceEur,
              changePct: quote.changePct,
              existing: existingRow,
              expectedSource: isXbtForkSymbol(key.symbol)
                ? XBT_LIVE_SOURCE
                : tag,
            })
          : null;
        if (!quote || decision?.action !== "write") {
          if (quote && decision?.action === "reject") {
            logger.warn("prices.refresh.shared_mark_rejected", {
              symbol: key.symbol,
              assetClass: key.assetClass,
              reason: decision.reason,
              nextPrice: quote.priceEur,
              previousPrice: decision.previousPrice,
            });
          }
          // Keep last good mark within attention window — do not fail the fleet.
          if (usableSharedRow(key, existingRow)) {
            cached += 1;
            continue;
          }
          failed += 1;
          failedKeys.add(symbolKey(key));
          errors.push(
            quote
              ? `Implausible CoinGecko mark for ${key.symbol} (${quote.priceEur})`
              : `CoinGecko: no quote for ${key.symbol}`,
          );
          continue;
        }
        const written = await upsertPriceCache({
          symbol: key.symbol,
          assetClass: key.assetClass,
          price: quote.priceEur,
          currency: "EUR",
          changePct: quote.changePct,
          source: tag,
        });
        if (written) fetched += 1;
        else {
          failed += 1;
          failedKeys.add(symbolKey(key));
        }
      }
    } catch (err) {
      // Isolate CoinGecko so equities refresh still runs after a 429/network error.
      const message =
        err instanceof Error ? err.message : "CoinGecko fetch failed";
      logger.warn("prices.refresh.coingecko_failed", {
        message,
        symbols: bitcoinStale.map((s) => s.symbol),
      });
      for (const key of bitcoinStale) {
        if (usableSharedRow(key, existingMap.get(symbolKey(key)))) {
          cached += 1;
          continue;
        }
        failed += 1;
        failedKeys.add(symbolKey(key));
        errors.push(
          message === "coingecko_rate_limit"
            ? `CoinGecko rate limited: ${key.symbol}`
            : `CoinGecko failed for ${key.symbol}: ${message}`,
        );
      }
    }
  }

  if (stockStale.length) {
    // Yahoo Finance is always available without a key (EU first; US fallback).
    // Paid keys (Polygon / Finnhub / AV) improve US coverage and rate limits.
    const usd = await resolveUsdEurForRefresh(creds);
    const usdEur = usd.rate;
    const useAvThrottle =
      !creds.polygonApiKey &&
      !creds.finnhubApiKey &&
      Boolean(creds.alphaVantageApiKey);

    for (const [index, key] of stockStale.entries()) {
      try {
        // The key is the identity: the fetch and its vendor candidates are a
        // pure function of the key (`sharedStockFetchIdentity`, router
        // `sharedKey`), incl. the EU exchange fallback. No household's name,
        // ISIN, cost or ticker goes into a shared fetch, so the row is the
        // same no matter which household asked first.
        const quote = await fetchRoutedStockQuoteEur({
          symbol: key.symbol,
          assetClass: key.assetClass,
          creds,
          usdEur,
          usdEurIsFallback: usd.fallback,
          ...sharedStockFetchIdentity(key.symbol),
          name: null,
          sharedKey: true,
        });
        if (!quote) {
          failed += 1;
          failedKeys.add(symbolKey(key));
          errors.push(`No quote for ${key.symbol}`);
        } else if (quoteUsedFallbackUsdRate(quote, usd.fallback)) {
          // Converted with the static USD/EUR fallback (0.92 vs ~0.885 =
          // +3.9%): not a real mark, never stored as fresh. A Yahoo quote
          // in another currency used that currency's own rate and stays.
          logger.warn("prices.refresh.fallback_fx_quote_skipped", {
            symbol: key.symbol,
            assetClass: key.assetClass,
            nativeCurrency: quote.nativeCurrency ?? null,
          });
          failed += 1;
          failedKeys.add(symbolKey(key));
          errors.push(`No real USD/EUR rate for ${key.symbol}`);
        } else {
          const cachedRow = existingMap.get(symbolKey(key));
          // Ignore a legacy coin mark under this stock key as a reference.
          const existing =
            cachedRow && !isUntrustedStockCacheRow(key, cachedRow)
              ? cachedRow
              : undefined;
          // Shared-row guard against the last good shared value only (a
          // household's avg cost is user data and never decides a shared
          // write). Legacy `yfinance` rows (pre real-FX, possibly >10× wrong)
          // are not a trusted reference: the corrected quote overwrites them.
          const decision = decideSharedPriceWrite({
            nextPrice: quote.priceEur,
            changePct: quote.changePct,
            existing,
            expectedSource: isXbtForkSymbol(key.symbol)
              ? XBT_LIVE_SOURCE
              : null,
          });
          const previousPriceBase = decision.previousPrice;
          if (decision.action === "reject") {
            logger.warn("prices.refresh.implausible_mark_rejected", {
              symbol: key.symbol,
              assetClass: key.assetClass,
              reason: decision.reason,
              nextPriceBase: quote.priceEur,
              previousPriceBase,
              resolvedTicker: quote.resolvedTicker ?? null,
              displayName: quote.displayName ?? null,
            });
            if (isUsableCachedQuote(existing)) {
              cached += 1;
              continue;
            }
            failed += 1;
            failedKeys.add(symbolKey(key));
            errors.push(
              `Implausible mark for ${key.symbol} (${quote.priceEur}) vs prior ${previousPriceBase ?? "n/a"}`,
            );
            continue;
          }
          const written = await upsertPriceCache({
            symbol: key.symbol,
            assetClass: key.assetClass,
            price: quote.priceEur,
            currency: "EUR",
            changePct: quote.changePct,
            source: quote.source,
            marketTime: quote.marketTime,
          });
          if (written) fetched += 1;
          else {
            failed += 1;
            failedKeys.add(symbolKey(key));
            errors.push(`Invalid quote for ${key.symbol}`);
          }
        }
      } catch (err) {
        failed += 1;
        failedKeys.add(symbolKey(key));
        errors.push(
          err instanceof Error
            ? err.message
            : `Stock fetch failed: ${key.symbol}`,
        );
      }

      if (useAvThrottle && index < stockStale.length - 1) {
        await sleep(AV_DELAY_MS);
      }
    }
  }

  return {
    fetched,
    cached,
    failed,
    errors,
    failedSymbols: [...failedKeys].sort(),
  };
}

/** In-memory coin mark for a household-scoped coin (never stored shared). */
