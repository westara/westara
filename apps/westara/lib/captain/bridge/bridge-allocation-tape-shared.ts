/**
 * Listing currency of a price tape. price_history has no currency column, so
 * this is a hint: bitcoin closes are stored in EUR; equities follow the
 * listing. A bare ETF ticker is not treated as USD (detectMarket defaults
 * unknown tickers to the US). Unknown → null, and the 30 T delta stays hidden.
 */

import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { listingCurrencyHint } from "@/lib/captain/fleet/holdings-currency-shared";
import { normalizeCurrencyCode } from "@/lib/captain/fx/fx-shared";

export function allocationTapeCurrency(input: {
  assetClass: string;
  symbol: string;
  pricingTicker?: string | null;
}): string | null {
  const assetClass = input.assetClass.trim();
  if (assetClass === "cash" || assetClass === "other") return null;
  if (assetClass === "bitcoin" || isBtcSymbol(input.symbol)) return "EUR";
  const hint = listingCurrencyHint(input.pricingTicker, assetClass);
  if (assetClass === "etf" && hint === "USD") return null;
  if (!hint) return null;
  const code = normalizeCurrencyCode(hint);
  return /^[A-Z]{3}$/.test(code) ? code : null;
}
