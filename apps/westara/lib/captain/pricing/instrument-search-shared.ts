import {
  classifyIdentifier,
  isDerivativeYahooSymbol,
} from "@/lib/captain/pricing/pricing-ticker-shared";
import {
  companyNameHintForSymbol,
  companyNameHintForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";

/** Re-export catalog WKN → name (single source of truth). */
export { companyNameHintForWkn } from "@/lib/captain/pricing/wkn-ticker-shared";

export type InstrumentListingSearchResult = {
  symbol: string;
  pricingTicker: string;
  name: string;
  exchange: string;
  isEu: boolean;
  /** Listing currency hint (EUR, USD, CAD, …) when known. */
  currency?: string | null;
};

const EU_EXCHANGE_LABELS: Record<string, string> = {
  XETRA: "Xetra",
  XETR: "Xetra",
  ETR: "Xetra",
  FRA: "Frankfurt",
  GER: "Germany",
  HAM: "Hamburg",
  HAN: "Hamburg",
  PAR: "Paris",
  AMS: "Amsterdam",
  MIL: "Milan",
  LSE: "London",
  SWX: "Swiss",
  VIE: "Vienna",
  STU: "Stuttgart",
  DUS: "Düsseldorf",
  MUN: "Munich",
  BER: "Berlin",
};

/** Strip venue prefix / Yahoo suffix for comparison with logbook symbol. */
export function normalizeListingSymbol(symbol: string): string {
  const trimmed = symbol.trim().toUpperCase();
  if (!trimmed) return "";
  const colon = trimmed.indexOf(":");
  if (colon !== -1) return trimmed.slice(colon + 1);
  const dot = trimmed.lastIndexOf(".");
  if (dot > 0) return trimmed.slice(0, dot);
  return trimmed;
}

export function listingDiffersFromLogbook(
  logbookSymbol: string,
  listingSymbol: string,
): boolean {
  const logbook = normalizeListingSymbol(logbookSymbol);
  const listing = normalizeListingSymbol(listingSymbol);
  if (!logbook || !listing) return false;
  return logbook !== listing;
}

/** True when the stored ticker is still an unverified guess from the logbook label. */
export function isDefaultEuListingGuess(
  pricingTicker: string,
  displaySymbol: string,
): boolean {
  const normalized = pricingTicker.trim().toUpperCase();
  const symbol = displaySymbol.trim().toUpperCase();
  if (!symbol) return false;
  if (!normalized) return true;
  return (
    normalized === symbol ||
    normalized === `XETR:${symbol}` ||
    normalized === `${symbol}.DE`
  );
}

export function formatListingExchangeLabel(exchange: string): string {
  const code = exchange.trim().toUpperCase();
  if (!code) return "";
  return EU_EXCHANGE_LABELS[code] ?? code;
}

/** Prefer company-name search when the logbook label is a bare symbol (often US-style). */
export function shouldPreferCompanyNameListingSearch(input: {
  displaySymbol?: string;
  instrumentName?: string | null;
  listingInput?: string;
}): boolean {
  const symbol = input.displaySymbol?.trim().toUpperCase() ?? "";
  const name = input.instrumentName?.trim() ?? "";
  if (!symbol || !name || name.toUpperCase() === symbol) return false;

  const kind = classifyIdentifier(symbol);
  if (kind !== "symbol") return false;

  const listing = input.listingInput?.trim().toUpperCase() ?? "";
  if (!listing || listing === symbol || listing === `XETR:${symbol}`) {
    return true;
  }
  return false;
}

function isListingInputSearchable(
  listing: string | undefined,
  displaySymbol: string | undefined,
): boolean {
  const trimmed = listing?.trim();
  if (!trimmed || trimmed.length < 2) return false;
  if (isDerivativeYahooSymbol(trimmed)) return false;
  if (
    classifyIdentifier(trimmed) === "wkn" ||
    classifyIdentifier(trimmed) === "isin"
  ) {
    return false;
  }
  const symbol = displaySymbol?.trim().toUpperCase() ?? "";
  const upper = trimmed.toUpperCase();
  if (symbol && (upper === symbol || upper === `XETR:${symbol}`)) {
    return false;
  }
  return true;
}

/**
 * Best company-name string for Yahoo search.
 * Prefer real company names over short codes; expand WKN via hints.
 */
function companyNameSearchHint(input: {
  instrumentName?: string | null;
  displaySymbol?: string;
  wkn?: string;
}): string | null {
  const name = input.instrumentName?.trim() ?? "";
  const symbol = input.displaySymbol?.trim().toUpperCase() ?? "";
  const symbolKind = symbol ? classifyIdentifier(symbol) : "empty";

  // Catalog WKN name first — bank strings like "TEXAS PAC.LD CORP. DL-,01"
  // otherwise Yahoo-match a different company (Latecoere via DL-,01).
  const catalogName =
    companyNameHintForWkn(input.wkn) ||
    (symbolKind === "wkn" ? companyNameHintForWkn(symbol) : null) ||
    companyNameHintForSymbol(symbol);
  if (catalogName) return catalogName;

  // Full security names from bank exports (e.g. "METAPLANET INC. REGISTERED…")
  if (name.length >= 2) {
    const asCode = name.toUpperCase();
    const hintFromName =
      companyNameHintForSymbol(asCode) || companyNameHintForWkn(asCode);
    if (hintFromName) return hintFromName;
    if (symbolKind === "wkn" || name.length > 5 || name.includes(" ")) {
      return simplifySecurityNameForSearch(name);
    }
  }

  return null;
}

/**
 * Bank security names → short Yahoo-friendly query.
 * "METAPLANET INC. REGISTERED SHARES O.N." → "METAPLANET"
 *
 * Important: do not use `\bWORD\.?\b` for corp suffixes — `\b` matches *before*
 * the period, so optional `\.?` is skipped and orphan `.` tokens remain
 * (search box looked like "METAPLANET ." / "TOPICUS.COM .").
 */
export function simplifySecurityNameForSearch(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "";
  const withoutNoise = trimmed
    .replace(/\bREGISTERED\b/gi, " ")
    .replace(/\bSHARES?\b/gi, " ")
    // Bearer shares: O.N. / ON / O. N. (consume full form)
    .replace(/\bO\.\s*N\.?\b/gi, " ")
    .replace(/\bON\b/gi, " ")
    .replace(/\bINH(?:ABER)?\.?\b/gi, " ")
    // Par-value / currency tails Yahoo matches across companies (DL-,01 / EO-,01)
    .replace(/\b(?:EO|EUR|DL|USD)[-\s,]*\d[\d,.]*\b/gi, " ")
    // Corp suffixes — period is outside word boundary (see note above)
    .replace(/\b(INC|LTD|CORP|LLC|PLC|GMBH)\.?/gi, " ")
    .replace(/\bCO\./gi, " ")
    // Lone leftover dots from bad bank strings / partial suffix matches
    .replace(/(^|\s)\.+(?=\s|$)/g, " ")
    .replace(/\.+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  // First 1–3 tokens, max ~40 chars
  const tokens = withoutNoise.split(" ").filter(Boolean);
  if (tokens.length === 0) return trimmed.slice(0, 40);
  const head = tokens.slice(0, 3).join(" ");
  // Domain-style tokens (TOPICUS.COM) keep their internal dots; strip trailing punct.
  const cleaned = head.replace(/[.,;:]+$/g, "").trim();
  return cleaned.length >= 2 ? cleaned : trimmed.slice(0, 40);
}

/**
 * Default text for the feed search box (name / ISIN / known WKN expansion).
 * Never returns a bare WKN — those fail on Yahoo.
 */
export function defaultListingSearchSeed(input: {
  listingInput?: string;
  instrumentName?: string | null;
  displaySymbol?: string;
  isin?: string;
  wkn?: string;
}): string {
  return buildListingSearchQuery(input);
}

export type FeedMarkSoftNoteTone = "info" | "caution";

/** Locale-neutral soft notes under a live quote (map to i18n on the client). */
export type FeedMarkSoftNoteSpec =
  | {
      code: "symbol_listing_diff";
      tone: FeedMarkSoftNoteTone;
      symbol: string;
      listing: string;
    }
  | {
      code: "fx_listing";
      tone: FeedMarkSoftNoteTone;
      listingCcy: string;
      portfolio: string;
    }
  | { code: "non_eu_listing"; tone: FeedMarkSoftNoteTone };

export type FeedMarkSoftNote = {
  /** Short calm line under the quote or selection. */
  message: string;
  tone: FeedMarkSoftNoteTone;
  /** Present when built from specs — preferred for i18n. */
  spec?: FeedMarkSoftNoteSpec;
};

/**
 * Soft note specs when the chosen mark listing differs from the Symbol
 * or portfolio book — never blocks save.
 */
export function buildFeedMarkSoftNoteSpecs(input: {
  logbookSymbol: string;
  feedTicker: string;
  nativeCurrency?: string | null;
  portfolioCurrency?: string;
  assetClass?: string;
  isEuListing?: boolean;
}): FeedMarkSoftNoteSpec[] {
  const notes: FeedMarkSoftNoteSpec[] = [];
  const logbook = input.logbookSymbol.trim().toUpperCase();
  const feed = input.feedTicker.trim().toUpperCase();
  const listingCcy = input.nativeCurrency?.trim().toUpperCase() ?? "";
  const portfolio = (input.portfolioCurrency ?? "EUR").trim().toUpperCase();

  if (logbook && feed && listingDiffersFromLogbook(logbook, feed)) {
    notes.push({
      code: "symbol_listing_diff",
      tone: "info",
      symbol: logbook,
      listing: feed,
    });
  }

  if (
    listingCcy &&
    listingCcy !== portfolio &&
    listingCcy !== "EURX" &&
    !(listingCcy === "EUR" && portfolio === "EUR")
  ) {
    notes.push({
      code: "fx_listing",
      tone: "info",
      listingCcy,
      portfolio,
    });
  }

  const preferEu =
    input.assetClass === "eu_equity" || input.assetClass === "etf";
  if (preferEu && input.isEuListing === false && feed) {
    notes.push({
      code: "non_eu_listing",
      tone: "caution",
    });
  }

  return notes;
}

export function formatFeedMarkSoftNoteEn(
  spec: FeedMarkSoftNoteSpec,
): FeedMarkSoftNote {
  switch (spec.code) {
    case "symbol_listing_diff":
      return {
        tone: spec.tone,
        spec,
        message: `Symbol ${spec.symbol} · Price listing ${spec.listing}`,
      };
    case "fx_listing":
      return {
        tone: spec.tone,
        spec,
        message: `Price listing trades in ${spec.listingCcy}; fleet shows value in ${spec.portfolio}. Dual listings can differ slightly from your broker venue.`,
      };
    case "non_eu_listing":
      return {
        tone: spec.tone,
        spec,
        message:
          "Non-EU listing selected. A EUR European listing is often closer to how euro-book trades settle.",
      };
  }
}

/**
 * Soft notes when the chosen mark listing differs from the logbook label
 * or portfolio EUR book — never blocks save. EN messages for tests / fallbacks.
 */
export function buildFeedMarkSoftNotes(input: {
  logbookSymbol: string;
  feedTicker: string;
  nativeCurrency?: string | null;
  portfolioCurrency?: string;
  assetClass?: string;
  isEuListing?: boolean;
}): FeedMarkSoftNote[] {
  return buildFeedMarkSoftNoteSpecs(input).map(formatFeedMarkSoftNoteEn);
}

/** Ordered Yahoo queries — skips WKN-only and futures symbols. */
export function buildListingSearchQueries(input: {
  listingInput?: string;
  instrumentName?: string | null;
  displaySymbol?: string;
  isin?: string;
  wkn?: string;
}): string[] {
  const listing = input.listingInput?.trim();
  const name = input.instrumentName?.trim();
  const symbol = input.displaySymbol?.trim();
  const isin = input.isin?.trim();

  const queries: string[] = [];
  const seen = new Set<string>();
  const add = (value?: string | null) => {
    const trimmed = value?.trim();
    if (!trimmed || trimmed.length < 2) return;
    const key = trimmed.toUpperCase();
    if (seen.has(key)) return;
    if (isDerivativeYahooSymbol(trimmed)) return;
    if (classifyIdentifier(trimmed) === "wkn") return;
    seen.add(key);
    queries.push(trimmed);
  };

  if (isListingInputSearchable(listing, symbol)) add(listing);
  add(companyNameSearchHint(input));
  if (input.wkn?.trim()) add(companyNameHintForWkn(input.wkn));
  if (symbol && classifyIdentifier(symbol) === "wkn") {
    add(companyNameHintForWkn(symbol));
  }
  if (
    shouldPreferCompanyNameListingSearch({
      displaySymbol: symbol,
      instrumentName: name,
      listingInput: listing,
    }) ||
    (symbol && classifyIdentifier(symbol) === "wkn")
  ) {
    if (name) add(simplifySecurityNameForSearch(name));
    add(isin);
    return queries;
  }
  if (name) add(simplifySecurityNameForSearch(name));
  add(isin);
  if (symbol && classifyIdentifier(symbol) === "symbol") add(symbol);
  return queries;
}

/** Build the best single query for Yahoo listing search from feed-setup fields. */
export function buildListingSearchQuery(input: {
  listingInput?: string;
  instrumentName?: string | null;
  displaySymbol?: string;
  isin?: string;
  wkn?: string;
}): string {
  return buildListingSearchQueries(input)[0] ?? "";
}
