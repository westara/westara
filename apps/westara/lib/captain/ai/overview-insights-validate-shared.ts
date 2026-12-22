/**
 * Validator for model-phrased Übersicht facts (P3 §6). A rejected item falls
 * back to the template. Model text is rendered as plain text only.
 */

import { CANON_BANNED_CLAIM_PATTERNS } from "@captain/marketing-shared/marketing-banned-claims-shared";
import { normalizeOverviewNumberText } from "@/lib/captain/ai/overview-insights-copy-shared";

export const OVERVIEW_PHRASE_MAX_CHARS = 120;

/** Describe, don't prescribe (Legal guardrails §3), DE + EN. */
export const OVERVIEW_BANNED_WORD_PATTERNS: readonly RegExp[] = [
  /solltest/i,
  /\bsollten\b/i,
  /empfehl/i,
  /absetzbar/i,
  /zu\s+viel/i,
  /\bkauf/i,
  /verkauf/i,
  /\bhalten\b/i,
  /passt\s+zu\s+dir/i,
  /\bshould\b/i,
  /recommend/i,
  /deductible/i,
  /too\s+much/i,
  /\bbuy\b/i,
  /\bsell\b/i,
  /\bhold\b/i,
  /\bmust\b/i,
  /\bmüss/i,
  /dringend/i,
  /\burgent/i,
  /\bsofort\b/i,
  /\bimmediately\b/i,
];

/** View-neutral rule (Legal C8): no possessive for the data. */
export const OVERVIEW_DATA_POSSESSIVE_PATTERNS: readonly RegExp[] = [
  /\bdein\w*/i,
  /\byour\b/i,
  /\byours\b/i,
];

export type OverviewPhraseRejection =
  | "empty"
  | "too_long"
  | "markup"
  | "missing_number"
  | "extra_digit"
  | "possessive"
  | "banned_word";

export function validateOverviewPhrase(
  text: string,
  numbers: readonly string[],
): { ok: true; text: string } | { ok: false; reason: OverviewPhraseRejection } {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, reason: "empty" };
  if (trimmed.length > OVERVIEW_PHRASE_MAX_CHARS) {
    return { ok: false, reason: "too_long" };
  }
  if (/[<>*_`#[\]]/.test(trimmed)) return { ok: false, reason: "markup" };

  const plain = normalizeOverviewNumberText(trimmed);
  let rest = plain;
  for (const raw of numbers) {
    const number = normalizeOverviewNumberText(raw).trim();
    if (!number) continue;
    if (!rest.includes(number)) return { ok: false, reason: "missing_number" };
    rest = rest.split(number).join(" ");
  }
  if (/\d/.test(rest)) return { ok: false, reason: "extra_digit" };

  if (OVERVIEW_DATA_POSSESSIVE_PATTERNS.some((p) => p.test(plain))) {
    return { ok: false, reason: "possessive" };
  }
  if (
    OVERVIEW_BANNED_WORD_PATTERNS.some((p) => p.test(plain)) ||
    CANON_BANNED_CLAIM_PATTERNS.some((claim) => claim.pattern.test(plain))
  ) {
    return { ok: false, reason: "banned_word" };
  }
  return { ok: true, text: trimmed };
}
