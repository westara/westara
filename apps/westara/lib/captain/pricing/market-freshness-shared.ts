/** Client-safe portfolio-level market data freshness — re-exports and defaults. */

export type {
  MarketFreshnessFacts,
  MarketFreshnessOptions,
  MarketFreshnessRow,
  MarketFreshnessSummary,
} from "@/lib/captain/pricing/market-freshness-copy-shared";

export {
  countMarketFeedAttention,
  formatMarketPriceClock,
  gatherMarketFreshnessFacts,
} from "@/lib/captain/pricing/market-freshness-copy-shared";

import {
  defaultMarketFreshnessTranslator,
  formatMarketPriceRelativeLocalized,
  type MarketFreshnessOptions,
  type MarketFreshnessRow,
  type MarketFreshnessSummary,
  presentMarketFreshness,
} from "@/lib/captain/pricing/market-freshness-copy-shared";

const DEFAULT_EN_TRANSLATOR = defaultMarketFreshnessTranslator();

/** English-default relative label — tests and legacy callers. */
export function formatMarketPriceRelative(
  value: string | null,
  now = Date.now(),
): string | null {
  return formatMarketPriceRelativeLocalized(
    value,
    now,
    DEFAULT_EN_TRANSLATOR,
    "en-US",
  );
}

export function summarizeMarketFreshness(
  rows: MarketFreshnessRow[],
  options: MarketFreshnessOptions = {},
): MarketFreshnessSummary {
  return presentMarketFreshness(rows, options, DEFAULT_EN_TRANSLATOR, "en");
}

/** Sticky bar clock label derived from portfolio price freshness. */
export function barLastUpdatedFromFreshness(
  summary: MarketFreshnessSummary,
): string {
  return summary.priceClockLabel ?? "—";
}
