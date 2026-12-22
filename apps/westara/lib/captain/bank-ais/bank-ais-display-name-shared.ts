/**
 * Legal / catalog bank name → short list title.
 * Ops Support uses this grain — no AG/eG/GmbH legal-entity strings.
 */

/** Trailing German (and common EU) legal-form suffixes — not the brand. */
const LEGAL_ENTITY_SUFFIX =
  /(?:\s+(?:GmbH(?:\s*&\s*Co\.?\s*KG)?|UG(?:\s*\(haftungsbeschränkt\))?|KGaA|e\.?\s*G\.?|e\.?\s*V\.?|AG|SE|KG|OHG|GbR|N\.?V\.?|S\.?A\.?|plc|Ltd\.?|Inc\.?|LLC))+$/i;

/**
 * First clause before a comma, then drop AG/eG/GmbH-style suffixes.
 * (“Revolut Bank, Zweigniederlassung…” → “Revolut Bank”;
 * “Deutsche Bank AG” → “Deutsche Bank”).
 */
export function bankAisDisplayBankName(legal: string | null | undefined): {
  short: string;
  legal: string | null;
} {
  const full = legal?.replace(/\s+/g, " ").trim() ?? "";
  if (!full) return { short: "", legal: null };
  const comma = full.indexOf(",");
  const head = (comma >= 0 ? full.slice(0, comma) : full).trim();
  const stripped = head.replace(LEGAL_ENTITY_SUFFIX, "").trim();
  const short = stripped || head || full;
  if (!short) return { short: full, legal: null };
  return short === full ? { short, legal: null } : { short, legal: full };
}
