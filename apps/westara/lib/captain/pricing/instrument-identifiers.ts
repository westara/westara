/**
 * Published ISIN for a listing.
 * A real allocation wins. A checksum failure or an `X*` placeholder
 * falls through to the WKN catalog, then the symbol catalog.
 * Pure — client and server. Does not own the check digit itself.
 */

import { parsePublishedIsin } from "@/lib/captain/pricing/isin-check-digit-shared";
import {
  knownIsinForSymbol,
  knownIsinForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";

/**
 * ISIN worth storing. A published ISIN wins. A checksum failure or an
 * `X*` placeholder falls through to the WKN catalog, then the symbol catalog.
 * Null means there is no ISIN to store.
 */
export function publishedIsinForInstrument(input: {
  isin?: string | null;
  wkn?: string | null;
  symbol?: string | null;
}): string | null {
  return (
    parsePublishedIsin(input.isin) ??
    parsePublishedIsin(knownIsinForWkn(input.wkn)) ??
    parsePublishedIsin(knownIsinForSymbol(input.symbol))
  );
}

/**
 * ISIN column for an instrument upsert.
 * A published ISIN already on the plan or the existing row is left alone.
 * Otherwise the plan takes the catalog ISIN, or null when the catalog has none.
 */
export function applyPublishedIsinToUpsertPlan<
  T extends {
    isin?: string | null;
    wkn?: string | null;
  },
>(
  planned: T,
  input: {
    existingIsin?: string | null;
    existingWkn?: string | null;
    symbol: string;
  },
): T {
  const storedIsin =
    planned.isin !== undefined ? planned.isin : (input.existingIsin ?? null);
  if (parsePublishedIsin(storedIsin)) return planned;
  return {
    ...planned,
    isin: publishedIsinForInstrument({
      isin: storedIsin,
      wkn: planned.wkn !== undefined ? planned.wkn : input.existingWkn,
      symbol: input.symbol,
    }),
  };
}
