/**
 * Locale-neutral live-quote probe failure copy.
 * Pure — no DB / server-only imports.
 */

import {
  classifyIdentifier,
  isConcretePricingListing,
  isYahooEuSuffix,
} from "@/lib/captain/pricing/pricing-ticker-shared";

function localTickerPart(ticker: string): string {
  const normalized = ticker.trim().toUpperCase();
  const colon = normalized.indexOf(":");
  if (colon !== -1) return normalized.slice(colon + 1);
  const dot = normalized.lastIndexOf(".");
  return dot === -1 ? normalized : normalized.slice(0, dot);
}

export function stockQuoteFailureMessage(input: {
  assetClass: string;
  ticker: string;
  displaySymbol?: string;
  wkn?: string | null;
  isin?: string | null;
}): string {
  const base =
    input.displaySymbol?.trim().toUpperCase() ||
    input.ticker.replace(/^[^:]+:/, "");
  const local = localTickerPart(input.ticker);
  const wknLike =
    classifyIdentifier(local) === "wkn" ||
    classifyIdentifier(base) === "wkn" ||
    Boolean(input.wkn?.trim());

  if (wknLike && !isConcretePricingListing(input.ticker)) {
    const wkn =
      input.wkn?.trim() || (classifyIdentifier(base) === "wkn" ? base : local);
    if (input.wkn?.trim()) {
      return `Could not resolve WKN ${wkn} automatically. Search listings by company name (e.g. Occidental Petroleum → OPC.HM), or enter the EU listing manually.`;
    }
    return `${wkn} is a German WKN, not a Price listing. Search listings by company name or enter the EU exchange code.`;
  }

  if (
    input.assetClass === "eu_equity" &&
    !input.ticker.includes(":") &&
    !isYahooEuSuffix(input.ticker)
  ) {
    return `EU listings need a venue prefix or Yahoo suffix — try XETR:${base} or ${base}.DE.`;
  }

  if (
    input.assetClass === "etf" &&
    !input.ticker.includes(":") &&
    !input.ticker.includes(".")
  ) {
    return `No quote for ${input.ticker}. European ETFs often need a prefix — try XETR:${base} or ${base}.DE.`;
  }

  return `No quote for ${input.ticker}. Check the Price listing (US: MSTR, EU: XETR:SAP or SAP.DE) under Settings → Integrations.`;
}
