/**
 * Single source of truth for well-known German WKN identities.
 *
 * Roles (see docs/identity-glossary.md):
 * - `ticker` → portfolio Symbol (captain label)
 * - `pricingTicker` → Price listing / live feed (when ≠ bare ticker)
 * - `isin` → optional global ID
 * - `name` → Yahoo / listing search company hint
 *
 * Used by import instrument map, ISIN backfill, Fleet heal, and feed search.
 */

export type KnownWknIdentity = {
  /** Portfolio Symbol (not a WKN). */
  ticker: string;
  /** ISO ISIN when well-known — fills VB depot rows that only ship WKN. */
  isin?: string;
  /**
   * Price listing when it must differ from bare `ticker`
   * (EU venue / Yahoo form). Omit when bare ticker or XETR:ticker is fine.
   */
  pricingTicker?: string;
  /** Company name for listing search (bare WKNs are not indexed on Yahoo). */
  name?: string;
};

/**
 * Catalog keyed by normalized WKN.
 * Add new depot regulars here only — search hints and EU listings derive from this.
 */
const KNOWN_WKN_ALIASES: Record<string, KnownWknIdentity> = {
  /** Strategy Inc (formerly MicroStrategy) — common Volksbank WKN */
  "722713": {
    ticker: "MSTR",
    isin: "US5949724083",
    name: "MicroStrategy",
  },
  /** Metaplanet — Frankfurt DN3 */
  A0DNH7: {
    ticker: "DN3",
    isin: "JP3481200008",
    name: "Metaplanet",
  },
  /** Topicus.com — Frankfurt; bare TOI is US oncology on Yahoo */
  A2QGR3: {
    ticker: "TOI",
    isin: "CA89072T1021",
    pricingTicker: "60D.F",
    name: "Topicus",
  },
  /** CleanSpark */
  A2PWWQ: {
    ticker: "CLSK",
    isin: "US18452B2097",
    name: "CleanSpark",
  },
  /** Crocs */
  A0HM52: {
    ticker: "CROX",
    isin: "US2270461096",
    name: "Crocs",
  },
  /** Booking Holdings */
  A2JEXP: {
    ticker: "BKNG",
    isin: "US09857L1089",
    name: "Booking Holdings",
  },
  /** Amazon (older DE WKN) — DE books often use AMZ.F */
  "906866": {
    ticker: "AMZN",
    isin: "US0231351067",
    pricingTicker: "AMZ.F",
    name: "Amazon",
  },
  /** Occidental (US WKN used in DE books) — Hamburg listing */
  "851921": {
    ticker: "OXY",
    isin: "US6745991058",
    pricingTicker: "OPC.HM",
    name: "Occidental Petroleum",
  },
  /** Texas Pacific Land — Frankfurt 9WY (Yahoo 9WY.F); US book is TPL */
  A2QL4H: {
    ticker: "TPL",
    isin: "US88262P1021",
    pricingTicker: "9WY.F",
    name: "Texas Pacific Land",
  },
  /** Qualcomm — Volksbank/FinAPI WKN as ticker; Frankfurt QCI */
  "883121": {
    ticker: "QCOM",
    isin: "US7475251036",
    pricingTicker: "QCI.F",
    name: "Qualcomm",
  },
  /** YPF ADR — Volksbank/FinAPI often ships WKN 886738 without ISIN */
  "886738": {
    ticker: "YPF",
    isin: "US9842451000",
    pricingTicker: "YPF.HM",
    name: "YPF S.A.",
  },
};

function normalizeWkn(wkn: string): string {
  return wkn.trim().toUpperCase();
}

function normalizeSymbolKey(symbol: string): string {
  return symbol.trim().toUpperCase();
}

/** Local listing code without venue prefix / Yahoo suffix (OPC.HM → OPC). */
function listingLocalSymbol(pricingTicker: string): string {
  const normalized = normalizeSymbolKey(pricingTicker);
  if (!normalized) return "";
  const colon = normalized.indexOf(":");
  if (colon !== -1) return normalized.slice(colon + 1);
  const dot = normalized.lastIndexOf(".");
  if (dot > 0) return normalized.slice(0, dot);
  return normalized;
}

export type CataloguedWknIdentity = KnownWknIdentity & { wkn: string };

/** Lazy reverse indexes (built once). */
let byTickerIndex: Map<string, CataloguedWknIdentity> | null = null;
let byListingLocalIndex: Map<string, CataloguedWknIdentity> | null = null;
let byIsinIndex: Map<string, CataloguedWknIdentity> | null = null;

function ensureReverseIndexes(): void {
  if (byTickerIndex && byListingLocalIndex && byIsinIndex) return;
  byTickerIndex = new Map();
  byListingLocalIndex = new Map();
  byIsinIndex = new Map();
  for (const [wkn, entry] of Object.entries(KNOWN_WKN_ALIASES)) {
    const catalogued: CataloguedWknIdentity = { ...entry, wkn };
    const ticker = normalizeSymbolKey(entry.ticker);
    if (ticker && !byTickerIndex.has(ticker)) {
      byTickerIndex.set(ticker, catalogued);
    }
    if (entry.pricingTicker) {
      const local = listingLocalSymbol(entry.pricingTicker);
      if (local && !byListingLocalIndex.has(local)) {
        byListingLocalIndex.set(local, catalogued);
      }
    }
    const isin = entry.isin?.trim().toUpperCase();
    if (isin && !byIsinIndex.has(isin)) {
      byIsinIndex.set(isin, catalogued);
    }
  }
}

function cataloguedForSymbol(
  symbol: string | null | undefined,
): CataloguedWknIdentity | null {
  const key = symbol?.trim() ? normalizeSymbolKey(symbol) : "";
  if (!key) return null;
  ensureReverseIndexes();
  return byTickerIndex?.get(key) ?? byListingLocalIndex?.get(key) ?? null;
}

export function knownWknIdentity(
  wkn: string | null | undefined,
): KnownWknIdentity | null {
  if (!wkn?.trim()) return null;
  return KNOWN_WKN_ALIASES[normalizeWkn(wkn)] ?? null;
}

/** All catalog entries (tests / diagnostics). */
export function listKnownWknIdentities(): ReadonlyArray<
  KnownWknIdentity & { wkn: string }
> {
  return Object.entries(KNOWN_WKN_ALIASES).map(([wkn, identity]) => ({
    wkn,
    ...identity,
  }));
}

export function knownTickerForWkn(
  wkn: string | null | undefined,
): string | null {
  return knownWknIdentity(wkn)?.ticker ?? null;
}

/** ISIN for a WKN when catalogued (null if unknown or WKN empty). */
export function knownIsinForWkn(wkn: string | null | undefined): string | null {
  if (!wkn?.trim()) return null;
  return knownWknIdentity(wkn)?.isin ?? null;
}

/**
 * Explicit Price listing for a WKN when the catalog pins a non-default feed
 * (e.g. 60D.F for Topicus, OPC.HM for Occidental). Null when callers should
 * fall through to resolvePricingTickerSync / defaultPricingTicker.
 */
export function knownPricingTickerForWkn(
  wkn: string | null | undefined,
): string | null {
  const listing = knownWknIdentity(wkn)?.pricingTicker?.trim();
  return listing ? listing.toUpperCase() : null;
}

/**
 * Price listing for a portfolio Symbol when catalogued under any WKN
 * (OXY → OPC.HM, TOI → 60D.F). Also matches listing local codes (OPC).
 */
export function knownPricingTickerForSymbol(
  symbol: string | null | undefined,
): string | null {
  const listing = cataloguedForSymbol(symbol)?.pricingTicker?.trim();
  return listing ? listing.toUpperCase() : null;
}

/** Catalog WKN for a captain ticker or listing local (QCOM → 883121). */
export function knownWknForSymbol(
  symbol: string | null | undefined,
): string | null {
  const wkn = cataloguedForSymbol(symbol)?.wkn?.trim();
  return wkn ? wkn.toUpperCase() : null;
}

/** Catalog ISIN for a captain ticker or listing local (QCOM → US7475251036). */
export function knownIsinForSymbol(
  symbol: string | null | undefined,
): string | null {
  const isin = cataloguedForSymbol(symbol)?.isin?.trim();
  return isin ? isin.toUpperCase() : null;
}

/** Captain ticker for a catalogued ISIN (US7475251036 → QCOM). */
export function knownTickerForIsin(
  isin: string | null | undefined,
): string | null {
  const key = isin?.trim().toUpperCase() ?? "";
  if (!key) return null;
  ensureReverseIndexes();
  return byIsinIndex?.get(key)?.ticker ?? null;
}

/** Yahoo-friendly company name for a WKN (null if unknown). */
export function companyNameHintForWkn(
  wkn: string | null | undefined,
): string | null {
  const name = knownWknIdentity(wkn)?.name?.trim();
  return name || null;
}

/**
 * Company name search hint for a short portfolio / listing symbol
 * (OXY, OPC, TOI, DN3, …). Built from the WKN catalog.
 */
export function companyNameHintForSymbol(
  symbol: string | null | undefined,
): string | null {
  return cataloguedForSymbol(symbol)?.name?.trim() || null;
}

/**
 * EU logbook Symbol → Price listing pairs from the catalog
 * (plus listing-local aliases, e.g. OPC → OPC.HM).
 * Merged into resolvePricingTickerSync by pricing-ticker-shared.
 */
export function catalogEuListingAliases(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const entry of Object.values(KNOWN_WKN_ALIASES)) {
    const listing = entry.pricingTicker?.trim().toUpperCase();
    if (!listing) continue;
    const ticker = normalizeSymbolKey(entry.ticker);
    if (ticker) out[ticker] = listing;
    const local = listingLocalSymbol(listing);
    if (local && local !== ticker) out[local] = listing;
  }
  return out;
}
