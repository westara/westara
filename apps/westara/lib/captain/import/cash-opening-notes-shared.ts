/**
 * Logbook notes for cash `opening_balance` rows from snapshot / bank statement.
 * Pure join — callers supply already-localized base labels.
 */

export type CashOpeningNotesKind = "snapshot" | "statement_closing";

/** English fallbacks when locale copy is unavailable (tests / last-resort client). */
export const CASH_OPENING_NOTES_FALLBACK = {
  snapshot: "Cash balance snapshot",
  statement_closing: "Bank statement closing",
} as const satisfies Record<CashOpeningNotesKind, string>;

/**
 * `base · detail` when detail is non-empty; otherwise base only.
 * Middle-dot separator matches existing captain note style.
 */
export function formatCashOpeningLogbookNotes(input: {
  baseLabel: string;
  detail?: string | null;
}): string {
  const base = input.baseLabel.trim();
  const detail = input.detail?.trim();
  if (!base) return detail ?? "";
  if (!detail) return base;
  return `${base} · ${detail}`;
}
