/**
 * Insert missing shared price_history bars for the showcase symbols.
 * Real vendor bars only. Existing rows are left as they are.
 */

import "server-only";

import { COIN_PRICE_ASSET_CLASS } from "@/lib/captain/pricing/crypto-pricing-route-shared";
import {
  appendPriceHistoryBarIfAbsent,
  fetchCoinGeckoHistory,
  fetchStockDailyHistory,
} from "@/lib/captain/pricing/price-history-service";
import { isValidSharedPrice } from "@/lib/captain/pricing/shared-price-guard-shared";
import { fetchUsdEurRateQuote } from "@/lib/captain/pricing/stock-quote-router";
import { fetchXbtDailyReferenceSeries } from "@/lib/captain/pricing/xbt-live-client";
import {
  isXbtForkSymbol,
  XBT_FORK_BOOK_SYMBOL,
  XBT_REFERENCE_HISTORY_START,
} from "@/lib/captain/pricing/xbt-live-shared";
import { resolveOwnerDatabaseUrl } from "@/lib/db/direct-database-url-shared";

import {
  missingShowcasePriceBars,
  SHOWCASE_COIN_HISTORY_DAYS,
  SHOWCASE_PRICE_HISTORY_DAYS,
  type ShowcasePriceBar,
  type ShowcasePriceInstrument,
  showcasePriceKey,
} from "./showcase-price-plan";

export type ShowcasePriceProgress = {
  symbol: string;
  source: string;
  fetched: number;
  inserted: number;
  bars: readonly ShowcasePriceBar[];
};

async function writeMissing(
  seen: Set<string>,
  bars: readonly ShowcasePriceBar[],
): Promise<ShowcasePriceBar[]> {
  const missing = missingShowcasePriceBars(seen, bars);
  const inserted: ShowcasePriceBar[] = [];
  for (const bar of missing) {
    seen.add(showcasePriceKey(bar));
    const wrote = await appendPriceHistoryBarIfAbsent({
      symbol: bar.symbol,
      assetClass: bar.assetClass,
      priceDate: bar.date,
      close: bar.close,
    });
    if (wrote) inserted.push(bar);
  }
  return inserted;
}

export async function insertShowcasePriceBars(
  instruments: readonly ShowcasePriceInstrument[],
  existing: ReadonlySet<string>,
  onProgress?: (note: ShowcasePriceProgress) => void,
): Promise<ShowcasePriceBar[]> {
  if (!resolveOwnerDatabaseUrl(process.env)) {
    throw new Error(
      "Showcase price history needs DATABASE_URL_UNPOOLED or DATABASE_SERVICE_URL.",
    );
  }
  const usd = await fetchUsdEurRateQuote({
    polygonApiKey: null,
    finnhubApiKey: null,
    coingeckoApiKey: process.env.COINGECKO_API_KEY?.trim() || null,
    alphaVantageApiKey: null,
    eurUsdFallback: 1,
    sources: {
      polygon: "none",
      finnhub: "none",
      coingecko: "free",
      alphaVantage: "none",
    },
    userKeysAllowed: false,
  });
  const seen = new Set(existing);
  const inserted: ShowcasePriceBar[] = [];
  for (const instrument of instruments) {
    const fetched: ShowcasePriceBar[] = [];
    let source = "none";
    if (instrument.quoteMode === "statement") {
      source = "statement_quote";
    } else if (isXbtForkSymbol(instrument.storageSymbol)) {
      source = "xbt.live";
      if (!usd.fallback && isValidSharedPrice(usd.rate)) {
        const series = await fetchXbtDailyReferenceSeries();
        for (const day of series) {
          if (day.date < XBT_REFERENCE_HISTORY_START) continue;
          fetched.push({
            symbol: XBT_FORK_BOOK_SYMBOL,
            assetClass: COIN_PRICE_ASSET_CLASS,
            date: day.date,
            close: day.priceUsd * usd.rate,
            source,
          });
        }
      } else {
        source = "usd_eur_unavailable";
      }
    } else if (instrument.assetClass === "bitcoin") {
      source = "coingecko";
      const bars = await fetchCoinGeckoHistory(
        instrument.symbol,
        SHOWCASE_COIN_HISTORY_DAYS,
      );
      for (const bar of bars) {
        fetched.push({
          symbol: instrument.storageSymbol,
          assetClass: COIN_PRICE_ASSET_CLASS,
          date: bar.date,
          close: bar.close,
          source,
        });
      }
    } else if (instrument.pricingTicker) {
      const stock = await fetchStockDailyHistory(
        {
          symbol: instrument.symbol,
          assetClass: instrument.assetClass,
          pricingTicker: instrument.pricingTicker,
        },
        undefined,
        undefined,
        SHOWCASE_PRICE_HISTORY_DAYS,
      );
      source = stock.source;
      for (const bar of stock.bars) {
        fetched.push({
          symbol: instrument.storageSymbol,
          assetClass: instrument.assetClass,
          date: bar.date,
          close: bar.close,
          source,
        });
      }
    } else {
      source = "no_pricing_ticker";
    }
    const wrote = await writeMissing(seen, fetched);
    inserted.push(...wrote);
    onProgress?.({
      symbol: instrument.storageSymbol,
      source,
      fetched: fetched.length,
      inserted: wrote.length,
      bars: wrote,
    });
  }
  return inserted;
}
