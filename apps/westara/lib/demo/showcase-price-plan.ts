/**
 * Which shared price bars the showcase seed may insert.
 * Missing rows only. Purge does not name the shared price tables.
 */

import { priceHistoryStorageSymbol } from "@/lib/captain/pricing/price-lookup-shared";

import type { ShowcaseHolding } from "./showcase-tenant-types";

/** Trading days that cover a 365-day chart. Real vendor bars only. */
export const SHOWCASE_PRICE_HISTORY_DAYS = 400;

/**
 * Public CoinGecko `market_chart` rejects a span longer than 365 days.
 * That span still fills a 365-day chart. A longer ask returns no bars.
 */
export const SHOWCASE_COIN_HISTORY_DAYS = 365;

export const SHOWCASE_PRICE_LOG_DEFAULT =
  "~/code/grok-runs/showcase-price-insert-log.local";

/** Leaf tables deleted with one member. Shared price tables are not here. */
export const SHOWCASE_MEMBER_PURGE_TABLES = [
  "ai_conversations",
  "import_jobs",
  "alerts",
  "watchlist",
  "audit_log",
  "budget_transactions",
  "budget_rules",
  "budget_entries",
  "household_contracts",
  "transactions",
  "holdings",
  "user_instruments",
  "account_statements",
  "cash_wallet_links",
  "savings_goal_accounts",
  "savings_goals",
  "aum_snapshots",
  "year_end_aum",
  "household_membership_history",
] as const;

export const SHOWCASE_BILLING_PURGE_TABLES = [
  "billing_donation_events",
  "billing_btcpay_invoices",
  "household_billing",
] as const;

export type ShowcasePriceInstrument = {
  symbol: string;
  assetClass: ShowcaseHolding["assetClass"];
  pricingTicker: string | null;
  quoteMode: ShowcaseHolding["quoteMode"];
  storageSymbol: string;
};

export type ShowcasePriceBar = {
  symbol: string;
  assetClass: ShowcaseHolding["assetClass"];
  date: string;
  close: number;
  source: string;
};

export function showcasePriceInstruments(
  holdings: readonly Pick<
    ShowcaseHolding,
    "symbol" | "assetClass" | "pricingTicker" | "quoteMode"
  >[],
): ShowcasePriceInstrument[] {
  const seen = new Set<string>();
  const out: ShowcasePriceInstrument[] = [];
  for (const holding of holdings) {
    if (holding.quoteMode === "statement") continue;
    const storageSymbol = priceHistoryStorageSymbol({
      symbol: holding.symbol,
      assetClass: holding.assetClass,
      pricingTicker: holding.pricingTicker,
    });
    const key = `${storageSymbol}|${holding.assetClass}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      symbol: holding.symbol,
      assetClass: holding.assetClass,
      pricingTicker: holding.pricingTicker,
      quoteMode: holding.quoteMode,
      storageSymbol,
    });
  }
  out.sort((a, b) => a.storageSymbol.localeCompare(b.storageSymbol));
  return out;
}

export function showcasePriceKey(bar: {
  symbol: string;
  assetClass: string;
  date: string;
}): string {
  return `${bar.symbol}|${bar.assetClass}|${bar.date}`;
}

/** Bars not already stored. A second pass over the same set inserts nothing. */
export function missingShowcasePriceBars(
  existing: ReadonlySet<string>,
  bars: readonly ShowcasePriceBar[],
): ShowcasePriceBar[] {
  const seen = new Set(existing);
  const out: ShowcasePriceBar[] = [];
  for (const bar of bars) {
    if (!Number.isFinite(bar.close) || bar.close <= 0) continue;
    const key = showcasePriceKey(bar);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(bar);
  }
  return out;
}
