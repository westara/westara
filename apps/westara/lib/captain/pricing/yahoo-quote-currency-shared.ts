/**
 * Yahoo chart `meta.currency` → ISO currency + minor-unit divisor, and the
 * EUR conversion for the global `price_cache` (always EUR).
 * Pure — no DB / server-only imports.
 *
 * Yahoo quotes some venues in minor units: London in pence (`GBp` / `GBX`),
 * Johannesburg in cents (`ZAc`), Tel Aviv in agorot (`ILA`). Those must be
 * divided by 100 before FX, or the mark is 100× too high.
 */

export type YahooQuoteCurrency = {
  /** ISO 4217 code of the major unit (e.g. GBP for `GBp`). */
  currency: string;
  /** Divide the quoted price by this to get the major unit (1 or 100). */
  minorUnitDivisor: number;
};

/** Case-sensitive Yahoo minor-unit codes (`GBp` ≠ `GBP`). */
const CASE_SENSITIVE_MINOR: Record<string, YahooQuoteCurrency> = {
  GBp: { currency: "GBP", minorUnitDivisor: 100 },
  ZAc: { currency: "ZAR", minorUnitDivisor: 100 },
};

/** Upper-case aliases Yahoo and vendors use for minor units / legacy codes. */
const UPPER_ALIASES: Record<string, YahooQuoteCurrency> = {
  GBX: { currency: "GBP", minorUnitDivisor: 100 },
  ZAC: { currency: "ZAR", minorUnitDivisor: 100 },
  ILA: { currency: "ILS", minorUnitDivisor: 100 },
  // Kept from the previous mapping: treated as the major unit.
  EURX: { currency: "EUR", minorUnitDivisor: 1 },
  USX: { currency: "USD", minorUnitDivisor: 1 },
};

/**
 * Normalize Yahoo's currency field. Returns null when the code is missing or
 * not a 3-letter ISO code — callers must then return no quote, not guess EUR.
 */
export function normalizeYahooQuoteCurrency(
  raw: string | null | undefined,
): YahooQuoteCurrency | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;
  const exact = CASE_SENSITIVE_MINOR[trimmed];
  if (exact) return exact;
  const upper = trimmed.toUpperCase();
  const alias = UPPER_ALIASES[upper];
  if (alias) return alias;
  if (!/^[A-Z]{3}$/.test(upper)) return null;
  return { currency: upper, minorUnitDivisor: 1 };
}

/** Price in the major unit (pence → pounds, cents → rand). */
export function yahooPriceInMajorUnit(
  price: number,
  quoteCurrency: YahooQuoteCurrency,
): number {
  return price / quoteCurrency.minorUnitDivisor;
}

/**
 * Convert a Yahoo price to EUR.
 * `rateToEur` = EUR per 1 unit of `quoteCurrency.currency` (ignored for EUR).
 * Returns null when the rate is unknown — never a guessed factor.
 */
export function convertYahooPriceToEur(
  price: number,
  quoteCurrency: YahooQuoteCurrency,
  rateToEur: number | null | undefined,
): number | null {
  if (!Number.isFinite(price) || price <= 0) return null;
  const major = yahooPriceInMajorUnit(price, quoteCurrency);
  if (quoteCurrency.currency === "EUR") return major;
  if (rateToEur == null || !Number.isFinite(rateToEur) || rateToEur <= 0) {
    return null;
  }
  const eur = major * rateToEur;
  return Number.isFinite(eur) && eur > 0 ? eur : null;
}
