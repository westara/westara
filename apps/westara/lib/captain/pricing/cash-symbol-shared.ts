/**
 * Leaf module (no imports): logbook cash symbols.
 *
 * Kept import-free on purpose. holding-bucket-shared imports this instead of
 * instrument-identity-shared, which breaks the cycle
 * asset-class-shared -> treasury-shared -> holding-bucket-shared ->
 * instrument-identity-shared -> asset-class-shared (TDZ, Sentry
 * JAVASCRIPT-NEXTJS-5M).
 */

/** Symbols that do not require a market-data feed in the logbook. */
export const LOGBOOK_CASH_SYMBOLS = new Set([
  "EUR",
  "USD",
  "CHF",
  "GBP",
  "CASH",
]);

export function isLogbookCashSymbol(symbol: string): boolean {
  return LOGBOOK_CASH_SYMBOLS.has(symbol.trim().toUpperCase());
}
