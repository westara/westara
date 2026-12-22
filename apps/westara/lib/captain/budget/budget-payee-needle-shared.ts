/** Persistable Regel needle. Leaf so rule conflicts do not import budget-rules-shared. */

import { foldEuropeanLetters } from "@/lib/captain/core/european-letters-shared";

/** Flatten booking / needle text so newlines and extra spaces do not miss a hit. */
export function normalizePayeeMatchText(value: string): string {
  return foldEuropeanLetters(value.trim().replace(/\s+/g, " "));
}

/** Persistable Regel needle — collapsed whitespace, max 64. */
export function normalizePayeeNeedle(value: string, maxLen = 64): string {
  return normalizePayeeMatchText(value).slice(0, maxLen);
}
