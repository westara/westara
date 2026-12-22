/** Client-safe ticker routing helpers for fleet symbols. */

import { catalogEuListingAliases } from "@/lib/captain/pricing/wkn-ticker-shared";

export type MarketRegion = "EU" | "US" | "CRYPTO";

const EU_YAHOO_SUFFIXES = [
  "DE",
  "PA",
  "AS",
  "L",
  "SW",
  "MI",
  "MC",
  "F",
  "HM",
  "SG",
  "DU",
  "MU",
  "BE",
  "HA",
  "BN",
  "BR",
  "VI",
  "HE",
  "ST",
  "OL",
  "CO",
  "IR",
] as const;

const EU_EXCHANGE_PREFIXES = [
  "XETR",
  "XFRA",
  "XETRA",
  "XHAM",
  "XPAR",
  "XAMS",
  "XLON",
  "XSWX",
  "XMIL",
] as const;

const VENUE_TO_YAHOO_SUFFIX: Record<string, string> = {
  XETR: "DE",
  XETRA: "DE",
  XFRA: "F",
  XHAM: "HM",
  XPAR: "PA",
  XAMS: "AS",
  XLON: "L",
  XSWX: "SW",
  XMIL: "MI",
};

/** Well-known display names / aliases → canonical Polygon-style ticker. */
const PRICING_TICKER_ALIASES: Record<string, string> = {
  TOTALENERGIES: "XPAR:TTE",
  "TOTAL ENERGIES": "XPAR:TTE",
  TTE: "XPAR:TTE",
  SAP: "XETR:SAP",
  SIEMENS: "XETR:SIE",
  SIE: "XETR:SIE",
  ALLIANZ: "XETR:ALV",
  ALV: "XETR:ALV",
  BMW: "XETR:BMW",
  "MERCEDES-BENZ": "XETR:MBG",
  MBG: "XETR:MBG",
  PCE1: "XETR:PCE1",
  /** Topicus.com — Frankfurt Yahoo form (canonical; bare TOI is US oncology). */
  TOPICUS: "60D.F",
  "TOPICUS.COM": "60D.F",
  "TOPICUS.COM INC": "60D.F",
  "TOPICUS.COM INC.": "60D.F",
};

/**
 * Prose / multi-word logbook labels → EU Price listing.
 * Short ticker pairs (OXY, TOI, OPC) live in `wkn-ticker-shared` catalog
 * and are merged via {@link catalogEuListingAliases}.
 */
const EU_LOGBOOK_LISTING_ALIASES: Record<string, string> = {
  OCCIDENTAL: "OPC.HM",
  "OCCIDENTAL PETROLEUM": "OPC.HM",
  "OCCIDENTAL PETROLEUM CORP": "OPC.HM",
  "OCCIDENTAL PETROLEUM CORPORATION": "OPC.HM",
  AXA: "CS.PA",
  TOPICUS: "60D.F",
};

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const WKN_RE = /^[A-Z0-9]{6}$/;

export type IdentifierKind = "isin" | "wkn" | "symbol" | "name" | "empty";

export function normalizeTickerInput(value: string): string {
  return value.trim().toUpperCase();
}

/** Yahoo futures/options symbols (e.g. QM=F crude oil) — not stock listings. */
export function isDerivativeYahooSymbol(symbol: string): boolean {
  const normalized = normalizeTickerInput(symbol);
  if (!normalized) return false;
  if (normalized.includes("=")) return true;
  const local = normalized.includes(":")
    ? normalized.slice(normalized.indexOf(":") + 1)
    : normalized;
  return local.includes("=");
}

export function isQuotableStockTicker(
  symbol: string,
  assetClass?: string,
): boolean {
  const normalized = normalizeTickerInput(symbol);
  if (!normalized) return false;
  if (isDerivativeYahooSymbol(normalized)) return false;
  if (assetClass === "eu_equity" || assetClass === "etf") {
    const kind = classifyIdentifier(normalized);
    if (kind === "wkn" || kind === "isin") return false;
  }
  return true;
}

export function classifyIdentifier(input: string): IdentifierKind {
  const normalized = normalizeTickerInput(input);
  if (!normalized) return "empty";
  if (ISIN_RE.test(normalized)) return "isin";
  if (WKN_RE.test(normalized)) return "wkn";
  if (normalized.includes(":") || isYahooEuSuffix(normalized)) {
    return "symbol";
  }

  // 1–5 alphanumeric: SAP, AAPL, 9WY, 1COV. Digit-leading Frankfurt
  // locals are real listings — 6-char codes stay WKN (checked above).
  if (/^[A-Z0-9]{1,5}$/.test(normalized)) {
    return "symbol";
  }

  return "name";
}

/** Synchronous resolver for symbols, aliases, and venue/suffix tickers (not ISIN/name search). */
export function resolvePricingTickerSync(
  input: string,
  assetClass?: string,
): string | null {
  const normalized = normalizeTickerInput(input);
  if (!normalized) return null;

  const alias = PRICING_TICKER_ALIASES[normalized];
  if (alias) return alias;

  if (assetClass === "eu_equity") {
    // Catalog first (OXY→OPC.HM, TOI→60D.F), then prose name aliases.
    const fromCatalog = catalogEuListingAliases()[normalized];
    if (fromCatalog) return fromCatalog;
    const euAlias = EU_LOGBOOK_LISTING_ALIASES[normalized];
    if (euAlias) return euAlias;
  }

  if (normalized.includes(":") || isYahooEuSuffix(normalized)) {
    return normalized;
  }

  if (assetClass === "eu_equity" || assetClass === "etf") {
    const kind = classifyIdentifier(normalized);
    if (kind === "wkn" || kind === "isin") return null;
    return `XETR:${normalized}`;
  }

  return normalized;
}

export function isYahooEuSuffix(ticker: string): boolean {
  const base = normalizeTickerInput(ticker);
  if (!base || base.includes(":")) return false;
  const dot = base.lastIndexOf(".");
  if (dot === -1) return false;
  const suffix = base.slice(dot + 1);
  return (EU_YAHOO_SUFFIXES as readonly string[]).includes(suffix);
}

export function isEuVenuePrefix(ticker: string): boolean {
  const base = normalizeTickerInput(ticker);
  const colon = base.indexOf(":");
  if (colon === -1) return false;
  const venue = base.slice(0, colon);
  return (EU_EXCHANGE_PREFIXES as readonly string[]).includes(venue);
}

export function detectMarket(
  ticker: string,
  assetClass?: string,
): MarketRegion {
  if (assetClass === "bitcoin") return "CRYPTO";

  const base = normalizeTickerInput(ticker);
  if (!base) {
    if (assetClass === "eu_equity") return "EU";
    if (assetClass === "us_equity") return "US";
    return "US";
  }

  if (isYahooEuSuffix(base) || isEuVenuePrefix(base)) return "EU";

  if (assetClass === "eu_equity") return "EU";
  if (assetClass === "us_equity") return "US";

  return "US";
}

export function toYfinanceSymbol(ticker: string): string {
  const base = normalizeTickerInput(ticker);
  if (!base) return "";

  if (isYahooEuSuffix(base)) return base;

  const colon = base.indexOf(":");
  if (colon !== -1) {
    const venue = base.slice(0, colon);
    const sym = base.slice(colon + 1);
    if (isYahooEuSuffix(sym)) return sym;
    const dot = sym.lastIndexOf(".");
    if (dot > 0 && isYahooEuSuffix(sym.slice(dot))) {
      return sym;
    }
    const suffix = VENUE_TO_YAHOO_SUFFIX[venue] ?? venue;
    return `${sym}.${suffix}`;
  }

  return base;
}

export function toPolygonTicker(ticker: string): string {
  const base = normalizeTickerInput(ticker);
  if (!base) return "";

  if (base.includes(":")) return base;

  if (isYahooEuSuffix(base)) {
    const dot = base.lastIndexOf(".");
    const sym = base.slice(0, dot);
    const suffix = base.slice(dot + 1);
    const venue =
      Object.entries(VENUE_TO_YAHOO_SUFFIX).find(
        ([, s]) => s === suffix,
      )?.[0] ?? "XETR";
    return `${venue}:${sym}`;
  }

  return base;
}

export function polygonTickerCandidates(
  symbol: string,
  assetClass: string,
): string[] {
  const base = symbol.trim().toUpperCase();
  if (!base) return [];

  if (base.includes(":")) {
    return [base];
  }

  if (isYahooEuSuffix(base)) {
    return [toPolygonTicker(base), base];
  }

  if (assetClass === "eu_equity" || assetClass === "etf") {
    const candidates = new Set<string>([base, toPolygonTicker(base)]);
    for (const prefix of EU_EXCHANGE_PREFIXES) {
      candidates.add(`${prefix}:${base}`);
    }
    return [...candidates];
  }

  return [base];
}

/** Local listing symbol without venue prefix or Yahoo exchange suffix. */
export function tickerLocalSymbol(ticker: string): string {
  const base = normalizeTickerInput(ticker);
  if (!base) return "";
  if (base.includes(":")) {
    const local = base.slice(base.indexOf(":") + 1);
    return tickerLocalSymbol(local);
  }
  if (isYahooEuSuffix(base)) {
    const dot = base.lastIndexOf(".");
    return base.slice(0, dot);
  }
  return base;
}

/**
 * True when the Price listing is a usable exchange code — not a WKN/ISIN
 * or prose name that still needs Yahoo search.
 *
 * Venue prefix / Yahoo suffix make the listing concrete even when the local
 * code is digit-leading (`XFRA:9WY`, `9WY.F`). Only WKN/ISIN locals stay
 * non-concrete (`XETR:851921`). Do not Yahoo-search WKN/bank names first
 * when this is true — that path matched Latecoere for Texas Pacific Land.
 */
export function isConcretePricingListing(ticker: string): boolean {
  const normalized = normalizeTickerInput(ticker);
  if (!normalized || isDerivativeYahooSymbol(normalized)) return false;

  if (isEuVenuePrefix(normalized) || isYahooEuSuffix(normalized)) {
    const local = tickerLocalSymbol(normalized);
    const kind = classifyIdentifier(local);
    return kind !== "wkn" && kind !== "isin";
  }

  return classifyIdentifier(normalized) === "symbol";
}

/**
 * When a pricing ticker is configured, resolved quotes must share its local
 * symbol (e.g. 60D.F / XETR:60D → local 60D). Prevents bare holding symbols
 * like TOI from accepting a different company on Yahoo.
 */
export function isResolvedTickerCompatibleWithPricing(
  pricingTicker: string | null | undefined,
  resolvedTicker: string | null | undefined,
): boolean {
  const pricing = pricingTicker?.trim();
  const resolved = resolvedTicker?.trim();
  if (!pricing || !resolved) return true;
  const expected = tickerLocalSymbol(pricing);
  const got = tickerLocalSymbol(resolved);
  if (!expected || !got) return true;
  return expected === got;
}

/**
 * Prefer major EU venues when the primary listing fails.
 * Frankfurt (.F) before Xetra (.DE): dual-listed midcaps often quote on FRA
 * when the Xetra Yahoo symbol 404s (Topicus 60D.F vs 60D.DE).
 */
const EU_SAME_LOCAL_YAHOO_SUFFIXES = [
  "F",
  "DE",
  "PA",
  "AS",
  "L",
  "SW",
  "MI",
  "HM",
] as const;

export function yfinanceTickerCandidates(
  symbol: string,
  assetClass: string,
  pricingTicker?: string | null,
): string[] {
  const out: string[] = [];
  const seen = new Set<string>();

  const add = (value: string | null | undefined) => {
    const normalized = value?.trim().toUpperCase();
    if (!normalized) return;
    const yf = toYfinanceSymbol(normalized);
    if (yf && !seen.has(yf)) {
      seen.add(yf);
      out.push(yf);
    }
    if (isYahooEuSuffix(normalized) && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  };

  const explicit = pricingTicker?.trim().toUpperCase() || null;
  const explicitLocal = explicit ? tickerLocalSymbol(explicit) : "";
  const holdingLocal = tickerLocalSymbol(symbol);
  const listingDiffersFromHolding =
    Boolean(explicitLocal) &&
    Boolean(holdingLocal) &&
    explicitLocal !== holdingLocal;

  // 1. Configured feed first
  add(explicit);

  // 2. Same-local EU venue expansion when the primary mapping may 404
  //    (e.g. XETR:60D → 60D.DE missing, but 60D.F quotes Topicus).
  if (explicitLocal && (assetClass === "eu_equity" || assetClass === "etf")) {
    for (const suffix of EU_SAME_LOCAL_YAHOO_SUFFIXES) {
      add(`${explicitLocal}.${suffix}`);
    }
    for (const prefix of EU_EXCHANGE_PREFIXES) {
      add(`${prefix}:${explicitLocal}`);
    }
  }

  // 3. Symbol aliases / sync resolution (Topicus TOI → 60D.F, etc.)
  add(resolvePricingTickerSync(symbol, assetClass));

  // 4. Holding-symbol fallbacks only when feed local matches the holding
  //    (or no explicit feed). Never fall back bare TOI when feed is 60D.
  if (!listingDiffersFromHolding) {
    for (const candidate of polygonTickerCandidates(symbol, assetClass)) {
      add(candidate);
    }
    add(symbol);
  }

  return out.filter(Boolean);
}

export function stockQuoteTickerCandidates(input: {
  symbol: string;
  assetClass: string;
  pricingTicker?: string | null;
}): { market: MarketRegion; polygon: string[]; yfinance: string[] } {
  const pricingTicker =
    input.pricingTicker?.trim().toUpperCase() ||
    resolvePricingTickerSync(input.symbol, input.assetClass);

  const market = detectMarket(pricingTicker ?? input.symbol, input.assetClass);
  const pricingLocal = pricingTicker ? tickerLocalSymbol(pricingTicker) : "";
  const holdingLocal = tickerLocalSymbol(input.symbol);
  const listingDiffersFromHolding =
    Boolean(pricingLocal) &&
    Boolean(holdingLocal) &&
    pricingLocal !== holdingLocal;

  const polygon: string[] = [];
  const polygonSeen = new Set<string>();
  const addPolygon = (value: string | null | undefined) => {
    const normalized = value?.trim().toUpperCase();
    if (!normalized || polygonSeen.has(normalized)) return;
    polygonSeen.add(normalized);
    polygon.push(normalized);
  };

  if (pricingTicker) {
    addPolygon(pricingTicker);
    if (listingDiffersFromHolding && pricingLocal) {
      for (const prefix of EU_EXCHANGE_PREFIXES) {
        addPolygon(`${prefix}:${pricingLocal}`);
      }
      addPolygon(toPolygonTicker(`${pricingLocal}.F`));
      addPolygon(`${pricingLocal}.F`);
      addPolygon(`${pricingLocal}.DE`);
    } else {
      for (const candidate of polygonTickerCandidates(
        input.symbol,
        input.assetClass,
      )) {
        addPolygon(candidate);
      }
    }
  } else {
    for (const candidate of polygonTickerCandidates(
      input.symbol,
      input.assetClass,
    )) {
      addPolygon(candidate);
    }
  }

  return {
    market,
    polygon,
    yfinance: yfinanceTickerCandidates(
      input.symbol,
      input.assetClass,
      pricingTicker,
    ),
  };
}

/**
 * Vendor candidates for a SHARED price_cache key (S0): derived from the key
 * alone, never from a household's book symbol, name, ISIN or typed ticker.
 *
 * Base: {@link stockQuoteTickerCandidates} with the key as both symbol and
 * listing. For a venue / suffix listing key (`60D.F`, `XFRA:9WY`) that alone
 * keeps only 1–2 Polygon candidates, because the pre-S0 exchange expansion ran
 * only when a household's book symbol differed from the listing. That
 * expansion depends only on the listing's local symbol, so it is added here
 * from the key: every EU venue prefix of the local, `XFRA:local`, `local.F`,
 * `local.DE` (same list as the "listing differs" branch above).
 *
 * Not added: the bare local symbol (`60D`). Pre-S0 it only came from a
 * household's book symbol, and bare tickers route to US venues, where the same
 * local can be another company. Every returned quote is still checked against
 * the key's local symbol by the router (`isResolvedTickerCompatibleWithPricing`).
 */
export function sharedKeyQuoteTickerCandidates(input: {
  keySymbol: string;
  assetClass: string;
  resolvedTicker?: string | null;
}): { market: MarketRegion; polygon: string[]; yfinance: string[] } {
  const keySymbol = normalizeTickerInput(input.keySymbol);
  const listing = normalizeTickerInput(input.resolvedTicker ?? "") || keySymbol;
  const base = stockQuoteTickerCandidates({
    symbol: keySymbol || listing,
    assetClass: input.assetClass,
    pricingTicker: listing || null,
  });
  const local = listing ? tickerLocalSymbol(listing) : "";
  const venueQualified =
    Boolean(local) &&
    local !== listing &&
    (isEuVenuePrefix(listing) || isYahooEuSuffix(listing));
  // A bare book key whose listing has the same local (`SAP` → `XETR:SAP`)
  // already gets the pre-S0 breadth from `polygonTickerCandidates(key)`.
  const keyQualified = isEuVenuePrefix(keySymbol) || isYahooEuSuffix(keySymbol);
  if (
    !venueQualified ||
    (!keyQualified && tickerLocalSymbol(keySymbol) === local)
  ) {
    return base;
  }

  const polygon = [...base.polygon];
  const seen = new Set(polygon);
  const add = (value: string) => {
    const normalized = value.trim().toUpperCase();
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    polygon.push(normalized);
  };
  for (const prefix of EU_EXCHANGE_PREFIXES) add(`${prefix}:${local}`);
  add(toPolygonTicker(`${local}.F`));
  add(`${local}.F`);
  add(`${local}.DE`);
  return { ...base, polygon };
}
