/**
 * Soft ISIN ↔ listing guard for quote probe.
 * Yahoo often returns the US primary ticker for a US ISIN (e.g. BKNG) while the
 * captain correctly prices a dual EU listing (PCE1.F / XFRA:PCE1). When the live
 * quote already matched the instrument name, do not hard-block that dual listing.
 */

import { isResolvedTickerCompatibleWithPricing } from "@/lib/captain/pricing/pricing-ticker-shared";
import { isSecurityNameCompatible } from "@/lib/captain/pricing/security-name-match-shared";

export type IsinListingMismatchInput = {
  /** Yahoo (or catalog) ticker resolved from the ISIN alone. */
  isinSuggestedTicker: string | null | undefined;
  /** Listing that actually returned a quote (e.g. PCE1.F). */
  resolvedTicker: string | null | undefined;
  instrumentName?: string | null;
  quoteDisplayName?: string | null;
};

/**
 * True when probe should reject the listing as ISIN-incompatible.
 * False when tickers match, data is incomplete, or dual listing is trusted via name.
 */
export function shouldBlockIsinListingMismatch(
  input: IsinListingMismatchInput,
): boolean {
  const suggested = input.isinSuggestedTicker?.trim();
  const resolved = input.resolvedTicker?.trim();
  if (!suggested || !resolved) return false;

  if (isResolvedTickerCompatibleWithPricing(suggested, resolved)) {
    return false;
  }

  // Different local symbols (BKNG vs PCE1) — allow only when both names are
  // present and match (dual listing of the same security). Missing names must
  // not bypass: isSecurityNameCompatible(null, …) is intentionally soft-true.
  const instrumentName = input.instrumentName?.trim() ?? "";
  const quoteName = input.quoteDisplayName?.trim() ?? "";
  if (
    instrumentName.length > 0 &&
    quoteName.length > 0 &&
    isSecurityNameCompatible(instrumentName, quoteName)
  ) {
    return false;
  }

  return true;
}

export function isinListingMismatchMessage(
  resolvedTicker: string,
  isin: string,
  suggestedTicker: string,
): string {
  return `Listing ${resolvedTicker} does not match ISIN ${isin} (Yahoo suggests ${suggestedTicker}). Pick the listing that matches your ISIN.`;
}
