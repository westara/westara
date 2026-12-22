/**
 * Instrument identity glossary helpers — Symbol / Price listing / ISIN / WKN.
 * See docs/identity-glossary.md. Client-safe.
 */

import { classifyIdentifier } from "@/lib/captain/pricing/pricing-ticker-shared";

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;
const WKN_RE = /^[A-Z0-9]{6}$/;

function parseIsin(value: string): string {
  const n = value.trim().toUpperCase();
  return ISIN_RE.test(n) ? n : "";
}

function parseWkn(value: string): string {
  const n = value.trim().toUpperCase();
  return WKN_RE.test(n) ? n : "";
}

export type InstrumentIdParts = {
  wkn?: string | null;
  isin?: string | null;
};

/**
 * Labeled identity line for position sheets and feed strips.
 * Shows both when both present; one when one; null when empty.
 * Labels are always English product terms (ISIN / WKN) — universal codes.
 */
export function formatInstrumentIdsLine(
  input: InstrumentIdParts,
): string | null {
  const wkn = input.wkn?.trim().toUpperCase() ?? "";
  const isin = input.isin?.trim().toUpperCase() ?? "";
  const parts: string[] = [];
  if (wkn) parts.push(`WKN ${wkn}`);
  if (isin && isin !== wkn) parts.push(`ISIN ${isin}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type SymbolIdentifierKindHint = {
  kind: "wkn" | "isin";
};

/**
 * Soft hint when the portfolio symbol looks like a bank code (WKN/ISIN),
 * not an exchange listing. Does not block save.
 * UI copy lives in logbook i18n (`symbolWknHint` / `symbolIsinHint`) — do not
 * bake English messages here.
 */
export function symbolIdentifierKindHint(
  symbol: string,
): SymbolIdentifierKindHint | null {
  const normalized = symbol.trim().toUpperCase();
  if (!normalized) return null;
  const kind = classifyIdentifier(normalized);
  if (kind === "wkn" || kind === "isin") {
    return { kind };
  }
  return null;
}

/** True when a value is a bank WKN/ISIN, not a captain nickname. */
export function isImportedBankIdTicker(
  value: string | null | undefined,
): boolean {
  const kind = classifyIdentifier(value ?? "");
  return kind === "wkn" || kind === "isin";
}

/**
 * When selecting a Price listing, backfill empty ISIN/WKN from search text or Symbol.
 * Does not overwrite IDs already on the instrument.
 */
export function idsFromListingContext(input: {
  searchQuery: string;
  displaySymbol: string;
  isin: string;
  wkn: string;
  effectiveIsin: string;
  effectiveWkn: string;
}): { isin: string; wkn: string } {
  const nextIsin =
    parseIsin(input.isin) ||
    parseIsin(input.searchQuery) ||
    parseIsin(input.effectiveIsin) ||
    (classifyIdentifier(input.displaySymbol) === "isin"
      ? input.displaySymbol.trim().toUpperCase()
      : "") ||
    "";
  const nextWkn =
    parseWkn(input.wkn) ||
    parseWkn(input.searchQuery) ||
    parseWkn(input.effectiveWkn) ||
    (classifyIdentifier(input.displaySymbol) === "wkn"
      ? input.displaySymbol.trim().toUpperCase()
      : "") ||
    "";
  return {
    isin: nextIsin || input.isin,
    wkn: nextWkn || input.wkn,
  };
}
