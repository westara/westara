/**
 * ISO 6166 ISIN check digit (Luhn over letter-expanded digits).
 * Pure — used to drop invented Grok ISINs before they reach the form.
 */

const ISIN_SHAPE_RE = /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/;

function expandIsinBody(body11: string): string {
  let expanded = "";
  for (const ch of body11) {
    if (ch >= "A" && ch <= "Z") {
      expanded += String(ch.charCodeAt(0) - 55);
    } else {
      expanded += ch;
    }
  }
  return expanded;
}

/** Check digit for the first 11 ISIN characters. */
export function computeIsinCheckDigit(body11: string): number {
  const expanded = expandIsinBody(body11.trim().toUpperCase());
  let sum = 0;
  let doubleIt = true;
  for (let i = expanded.length - 1; i >= 0; i -= 1) {
    let n = Number(expanded[i]);
    if (doubleIt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    doubleIt = !doubleIt;
  }
  return (10 - (sum % 10)) % 10;
}

export function isinMatchesCheckDigit(isin: string): boolean {
  const normalized = isin.trim().toUpperCase();
  if (!ISIN_SHAPE_RE.test(normalized)) return false;
  const expected = computeIsinCheckDigit(normalized.slice(0, 11));
  return Number(normalized[11]) === expected;
}

/** Shape + check digit. Null when empty or invalid. */
export function parseChecksumIsin(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!normalized) return null;
  return isinMatchesCheckDigit(normalized) ? normalized : null;
}

/**
 * A checksum-valid ISIN whose prefix is a real allocation.
 * `XS` is the international securities prefix. Other `X*` prefixes are
 * user-assigned (`XXX…` plus a WKN is not an ISIN).
 */
export function parsePublishedIsin(
  value: string | null | undefined,
): string | null {
  const isin = parseChecksumIsin(value);
  if (!isin) return null;
  const prefix = isin.slice(0, 2);
  if (prefix === "XS") return isin;
  if (prefix.startsWith("X")) return null;
  return isin;
}
