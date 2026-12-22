/**
 * Last-mile ISIN suggest — catalog first, Grok only when still blank.
 * Captain must apply. Never auto-write. Pure.
 */

import { parseOptionalWkn } from "@/lib/captain/pricing/instrument-identity-shared";
import { simplifySecurityNameForSearch } from "@/lib/captain/pricing/instrument-search-shared";
import {
  parseChecksumIsin,
  parsePublishedIsin,
} from "@/lib/captain/pricing/isin-check-digit-shared";
import {
  knownIsinForSymbol,
  knownIsinForWkn,
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
  knownWknForSymbol,
} from "@/lib/captain/pricing/wkn-ticker-shared";

export type IsinSuggestSource = "catalog" | "grok";
export type IsinSuggestConfidence = "high" | "medium" | "low";

export type IsinSuggestInput = {
  name?: string | null;
  wkn?: string | null;
  listing?: string | null;
  symbol?: string | null;
  /** Existing field — suggest is refused when this is already a valid ISIN. */
  currentIsin?: string | null;
};

export type IsinSuggestPayload = {
  name: string | null;
  wkn: string | null;
  listing: string | null;
};

export type IsinSuggestResult = {
  isin: string;
  source: IsinSuggestSource;
  confidence: IsinSuggestConfidence;
  wkn: string | null;
  listing: string | null;
};

export function sanitizeIsinSuggestName(
  name: string | null | undefined,
): string | null {
  const simplified = simplifySecurityNameForSearch(name ?? "");
  const cleaned = simplified.replace(/\s+/g, " ").trim();
  if (cleaned.length < 3) return null;
  if (/^[A-Z0-9]{1,6}$/i.test(cleaned) && parseOptionalWkn(cleaned)) {
    return null;
  }
  return cleaned.slice(0, 80);
}

export function catalogIsinForSuggestInput(
  input: IsinSuggestInput,
): string | null {
  const wkn =
    parseOptionalWkn(input.wkn) ?? parseOptionalWkn(input.symbol ?? "");
  return (
    knownIsinForWkn(wkn) ??
    knownIsinForSymbol(input.symbol) ??
    knownIsinForSymbol(input.listing)
  );
}

/** True when the field is not a published ISIN and we have identity to resolve. */
export function canSuggestInstrumentIsin(input: IsinSuggestInput): boolean {
  if (parsePublishedIsin(input.currentIsin)) return false;
  if (catalogIsinForSuggestInput(input)) return true;
  const payload = buildIsinSuggestPayload(input);
  return Boolean(payload.name || payload.wkn);
}

export function buildIsinSuggestPayload(
  input: IsinSuggestInput,
): IsinSuggestPayload {
  const wkn =
    parseOptionalWkn(input.wkn) ?? parseOptionalWkn(input.symbol ?? "");
  const listing = input.listing?.trim().toUpperCase() || null;
  return {
    name: sanitizeIsinSuggestName(input.name),
    wkn,
    listing: listing && listing.length >= 2 ? listing.slice(0, 48) : null,
  };
}

export function catalogIsinSuggestResult(
  input: IsinSuggestInput,
): IsinSuggestResult | null {
  const isin = catalogIsinForSuggestInput(input);
  if (!isin || !parseChecksumIsin(isin)) return null;
  const payload = buildIsinSuggestPayload(input);
  const wkn =
    payload.wkn ??
    knownWknForSymbol(input.symbol) ??
    knownWknForSymbol(input.listing);
  const listing =
    payload.listing ??
    knownPricingTickerForSymbol(input.symbol) ??
    knownPricingTickerForWkn(wkn);
  return {
    isin,
    source: "catalog",
    confidence: "high",
    wkn,
    listing,
  };
}

export type GrokIsinSuggestRaw = {
  isin?: string | null;
  wkn?: string | null;
  listing?: string | null;
  confidence?: string | null;
};

export function parseGrokIsinSuggest(
  raw: GrokIsinSuggestRaw | null | undefined,
): IsinSuggestResult | null {
  if (!raw) return null;
  const isin = parseChecksumIsin(raw.isin);
  if (!isin) return null;
  const confidence = raw.confidence?.trim().toLowerCase();
  if (confidence === "low") return null;
  return {
    isin,
    source: "grok",
    confidence: confidence === "high" ? "high" : "medium",
    wkn: parseOptionalWkn(raw.wkn),
    listing: raw.listing?.trim().toUpperCase() || null,
  };
}

/** Apply fills a blank or placeholder ISIN. A published ISIN stays. */
export function applyIsinSuggestion<
  T extends { isin: string; wkn: string; pricingTicker?: string },
>(values: T, suggestion: IsinSuggestResult): T {
  const next = {
    ...values,
    isin: parsePublishedIsin(values.isin) ?? suggestion.isin,
    wkn: values.wkn.trim() || suggestion.wkn || values.wkn,
  };
  if (typeof values.pricingTicker !== "string") return next;
  return {
    ...next,
    pricingTicker:
      values.pricingTicker.trim() || suggestion.listing || values.pricingTicker,
  };
}
