import {
  normalizeInstrumentSymbol,
  normalizePricingTicker,
} from "@/lib/captain/pricing/instrument-identity-shared";
import {
  classifyIdentifier,
  isEuVenuePrefix,
  isYahooEuSuffix,
} from "@/lib/captain/pricing/pricing-ticker-shared";

export const DEFAULT_EU_VENUE = "XETR";

export const EU_VENUE_OPTIONS: { value: string; label: string }[] = [
  { value: "XETR", label: "Xetra (XETR)" },
  { value: "XFRA", label: "Frankfurt (XFRA)" },
  { value: "XHAM", label: "Hamburg (XHAM)" },
  { value: "XPAR", label: "Euronext Paris (XPAR)" },
  { value: "XLON", label: "London (XLON)" },
  { value: "XSWX", label: "SIX Swiss (XSWX)" },
  { value: "XAMS", label: "Euronext Amsterdam (XAMS)" },
  { value: "XMIL", label: "Borsa Italiana (XMIL)" },
];

export function euListingLocalSymbol(ticker: string): string {
  return parseEuPricingTicker(ticker).localSymbol;
}

export function isWknOrIsinListingTicker(ticker: string): boolean {
  const local = euListingLocalSymbol(ticker);
  if (!local) return false;
  const kind = classifyIdentifier(local);
  return kind === "wkn" || kind === "isin";
}

export function isValidEuPricingTicker(ticker: string): boolean {
  const normalized = normalizePricingTicker(ticker);
  if (!normalized) return false;
  if (isWknOrIsinListingTicker(normalized)) return false;
  return isEuVenuePrefix(normalized) || isYahooEuSuffix(normalized);
}

/**
 * Canonical key for “same live feed?” comparisons.
 * Collapses dual EU forms: `XETR:SAP` ↔ `SAP.DE`, `XHAM:OPC` ↔ `OPC.HM`.
 * US / bare tickers stay as normalized upper-case.
 */
export function pricingTickerFeedKey(ticker: string): string {
  const raw = normalizePricingTicker(ticker);
  if (!raw) return "";

  // Plain US (or unknown bare) listing — no venue form to collapse.
  if (!raw.includes(":") && !isYahooEuSuffix(raw) && !isEuVenuePrefix(raw)) {
    return raw;
  }

  const { venue, localSymbol } = parseEuPricingTicker(raw);
  const { base } = splitEuListingSymbol(localSymbol);
  const local = (base || localSymbol).trim().toUpperCase();
  if (!local) return raw;
  return `${venue}:${local}`;
}

/** True when two Price listing strings refer to the same feed target. */
export function pricingTickersEquivalent(a: string, b: string): boolean {
  const keyA = pricingTickerFeedKey(a);
  const keyB = pricingTickerFeedKey(b);
  if (!keyA && !keyB) return true;
  if (!keyA || !keyB) return false;
  return keyA === keyB;
}

export function parseEuPricingTicker(ticker: string): {
  venue: string;
  localSymbol: string;
} {
  const normalized = normalizePricingTicker(ticker);
  if (!normalized) {
    return { venue: DEFAULT_EU_VENUE, localSymbol: "" };
  }

  if (isYahooEuSuffix(normalized)) {
    const dot = normalized.lastIndexOf(".");
    const localSymbol = normalized.slice(0, dot);
    const suffix = normalized.slice(dot + 1);
    const venue =
      Object.entries({
        XETR: "DE",
        XFRA: "F",
        XHAM: "HM",
        XPAR: "PA",
        XAMS: "AS",
        XLON: "L",
        XSWX: "SW",
        XMIL: "MI",
      }).find(([, value]) => value === suffix)?.[0] ?? DEFAULT_EU_VENUE;
    return { venue, localSymbol };
  }

  const colon = normalized.indexOf(":");
  if (colon === -1) {
    return { venue: DEFAULT_EU_VENUE, localSymbol: normalized };
  }
  return {
    venue: normalized.slice(0, colon),
    localSymbol: normalized.slice(colon + 1),
  };
}

export function splitEuListingSymbol(symbol: string): {
  base: string;
  yahooSuffix: string | null;
} {
  const normalized = normalizeInstrumentSymbol(symbol);
  if (!normalized) return { base: "", yahooSuffix: null };

  const dot = normalized.lastIndexOf(".");
  if (dot <= 0) return { base: normalized, yahooSuffix: null };

  const suffix = normalized.slice(dot + 1);
  if (!isYahooEuSuffix(`X.${suffix}`)) {
    return { base: normalized, yahooSuffix: null };
  }

  return {
    base: normalized.slice(0, dot),
    yahooSuffix: suffix,
  };
}

function isWknOrIsinLocalSymbol(local: string): boolean {
  const kind = classifyIdentifier(local);
  return kind === "wkn" || kind === "isin";
}

/** Normalize malformed EU tickers (e.g. XETR:OXY.DE → OXY.DE). */
export function normalizeEuPricingTicker(ticker: string): string {
  const normalized = normalizePricingTicker(ticker);
  if (!normalized) return "";

  if (isYahooEuSuffix(normalized)) {
    const dot = normalized.lastIndexOf(".");
    const local = dot === -1 ? normalized : normalized.slice(0, dot);
    if (isWknOrIsinLocalSymbol(local)) return "";
    return normalized;
  }

  const colon = normalized.indexOf(":");
  if (colon === -1) {
    if (isWknOrIsinLocalSymbol(normalized)) return "";
    return normalized;
  }

  const venue = normalized.slice(0, colon);
  const local = normalized.slice(colon + 1);
  if (isWknOrIsinLocalSymbol(local)) return "";
  if (isYahooEuSuffix(local)) return local;

  const { base, yahooSuffix } = splitEuListingSymbol(local);
  if (yahooSuffix) return `${base}.${yahooSuffix}`;

  return `${venue}:${base}`;
}

/** Value shown in the EU listing-symbol input. */
export function euListingFieldValue(pricingTicker: string): string {
  const normalized = normalizeEuPricingTicker(pricingTicker);
  if (!normalized) return "";
  if (isYahooEuSuffix(normalized)) return normalized;
  return parseEuPricingTicker(normalized).localSymbol;
}

/** Apply user input from the EU listing field to a stored pricing ticker. */
export function applyEuListingInput(
  listingInput: string,
  venue: string,
): string {
  const normalized = listingInput.trim().toUpperCase();
  if (!normalized) return "";

  if (isYahooEuSuffix(normalized)) {
    return normalized;
  }

  const { base, yahooSuffix } = splitEuListingSymbol(normalized);
  if (yahooSuffix) {
    return `${base}.${yahooSuffix}`;
  }

  if (normalized.includes(":")) {
    return normalizeEuPricingTicker(normalized);
  }

  const normalizedVenue = venue.trim().toUpperCase();
  if (!normalizedVenue || !base) return "";
  return `${normalizedVenue}:${base}`;
}

/** Keep venue and listing aligned when the user changes exchange. */
export function retargetEuVenue(
  pricingTicker: string,
  nextVenue: string,
): string {
  const normalized = normalizeEuPricingTicker(pricingTicker);
  if (!normalized) return "";

  const { localSymbol } = parseEuPricingTicker(normalized);
  if (!localSymbol) return "";

  return buildEuPricingTicker(nextVenue, localSymbol, "venue");
}

export function buildEuPricingTicker(
  venue: string,
  localSymbol: string,
  format: "venue" | "yahoo" = "venue",
): string {
  const normalizedVenue = venue.trim().toUpperCase();
  const { base, yahooSuffix } = splitEuListingSymbol(localSymbol);
  if (!normalizedVenue || !base) return "";

  if (format === "yahoo" || yahooSuffix) {
    const suffix =
      yahooSuffix ??
      {
        XETR: "DE",
        XETRA: "DE",
        XFRA: "F",
        XPAR: "PA",
        XAMS: "AS",
        XLON: "L",
        XSWX: "SW",
        XMIL: "MI",
      }[normalizedVenue] ??
      normalizedVenue;
    return `${base}.${suffix}`;
  }

  return `${normalizedVenue}:${base}`;
}

/** True when the Price listing string itself signals Europe (venue / Yahoo suffix). */
export function hasDecisiveEuListingShape(pricingTicker: string): boolean {
  const ticker = normalizePricingTicker(pricingTicker);
  if (!ticker) return false;
  return isYahooEuSuffix(ticker) || isEuVenuePrefix(ticker);
}
