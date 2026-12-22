/**
 * Soft security-name matching for quote verification.
 * Rejects clear wrong-company hits (Topicus vs Oncology) without blocking
 * dual listings, legal-suffix differences, or sparse instrument labels.
 * Pure — no DB / server-only imports.
 */

import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

/** Corporate / legal noise stripped before token compare. */
const LEGAL_SUFFIX_RE =
  /\b(inc|incorporated|corp|corporation|ltd|limited|plc|llc|llp|lp|ag|se|sa|nv|bv|gmbh|spa|srl|oyj|asa|ab|co|company|holdings?|group|the|registered|shares?|o\.?n\.?)\b/gi;

const NON_ALNUM_RE = /[^a-z0-9.\s]+/g;
const MULTISPACE_RE = /\s+/g;

/** Normalize for comparison: lower, strip legal suffixes, collapse noise. */
export function normalizeSecurityNameForMatch(name: string): string {
  return foldEuropeanLetters(name)
    .replace(LEGAL_SUFFIX_RE, " ")
    .replace(NON_ALNUM_RE, " ")
    .replace(MULTISPACE_RE, " ")
    .replace(/^[.\s]+|[.\s]+$/g, "")
    .trim();
}

function significantTokens(normalized: string): string[] {
  return normalized
    .split(" ")
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length >= 2);
}

/**
 * True when expected portfolio/instrument name is compatible with the
 * vendor quote display name. Soft: missing or ultra-short expected → ok.
 */
export function isSecurityNameCompatible(
  expectedName: string | null | undefined,
  quoteDisplayName: string | null | undefined,
): boolean {
  const expectedRaw = expectedName?.trim() ?? "";
  const quoteRaw = quoteDisplayName?.trim() ?? "";
  if (!expectedRaw || !quoteRaw) return true;

  const expected = normalizeSecurityNameForMatch(expectedRaw);
  const quote = normalizeSecurityNameForMatch(quoteRaw);
  if (!expected || !quote) return true;

  // Ticker-like / WKN-only labels are not identity checks.
  if (expected.length <= 3 && !expected.includes(" ")) return true;
  if (/^[a-z0-9]{6}$/.test(expected) && !expected.includes(" ")) return true;

  if (expected === quote) return true;
  if (quote.includes(expected) || expected.includes(quote)) return true;

  const expectedTokens = significantTokens(expected);
  const quoteTokens = significantTokens(quote);
  if (!expectedTokens.length || !quoteTokens.length) return true;

  const quoteSet = new Set(quoteTokens);
  const expectedSet = new Set(expectedTokens);

  let shared = 0;
  for (const token of expectedTokens) {
    if (quoteSet.has(token)) {
      shared += 1;
      continue;
    }
    // Soft stem: "topicus" in "topicus.com" token already normalized with dots
    for (const q of quoteSet) {
      if (q.includes(token) || token.includes(q)) {
        shared += 1;
        break;
      }
    }
  }

  if (shared === 0) return false;

  // Enough overlap relative to the shorter side (handles short expected names).
  const shorter = Math.min(expectedTokens.length, quoteTokens.length);
  if (shared / shorter >= 0.5) return true;

  // Single distinctive token (≥4 chars) shared is enough (e.g. "Topicus").
  for (const token of expectedTokens) {
    if (token.length < 4) continue;
    if (quoteSet.has(token)) return true;
    for (const q of quoteSet) {
      if (q.includes(token) || token.includes(q)) return true;
    }
  }

  // Reverse: quote's distinctive token fully inside expected set
  for (const token of quoteTokens) {
    if (token.length < 4) continue;
    if (expectedSet.has(token)) return true;
  }

  return false;
}

export function securityNameMismatchMessage(
  expectedName: string,
  quoteDisplayName: string,
  resolvedTicker?: string | null,
): string {
  const listing = resolvedTicker?.trim()
    ? ` (${resolvedTicker.trim().toUpperCase()})`
    : "";
  return `Quote name “${quoteDisplayName.trim()}”${listing} does not match “${expectedName.trim()}”. Pick the correct company listing.`;
}
