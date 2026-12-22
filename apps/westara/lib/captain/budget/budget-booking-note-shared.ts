/**
 * Captain note on a spending or income booking.
 * The edit sheet replaces the whole note. The import label is a different
 * column and is never written from this helper.
 */

export const BUDGET_BOOKING_NOTE_MAX_LEN = 500;

/** Ciphertext must not be replaced from the edit sheet. */
const BOOK_FIELD_PREFIX = "enc:book:v1:";

export type BudgetBookingNoteWrite = {
  /** Value to store when `changed` is true. Null clears the note. */
  notes: string | null;
  changed: boolean;
  /** The draft is longer than 500 characters. */
  overflow: boolean;
};

export function budgetBookingNoteIsSealed(
  existing: string | null | undefined,
): boolean {
  return (existing?.trim() ?? "").startsWith(BOOK_FIELD_PREFIX);
}

/** Saved note for the editor. Ciphertext stays hidden. */
export function visibleBudgetBookingNote(
  existing: string | null | undefined,
): string {
  if (budgetBookingNoteIsSealed(existing)) return "";
  return existing?.trim() ?? "";
}

/**
 * Replace the saved note with `draft`.
 * A blank draft clears it. A sealed note is left unchanged.
 */
export function saveBudgetBookingNote(
  existing: string | null | undefined,
  draft: string | null | undefined,
): BudgetBookingNoteWrite {
  if (budgetBookingNoteIsSealed(existing)) {
    return {
      notes: existing?.trim() ?? null,
      changed: false,
      overflow: false,
    };
  }
  const prior = visibleBudgetBookingNote(existing);
  const next = draft?.trim() ?? "";
  if (next.length > BUDGET_BOOKING_NOTE_MAX_LEN) {
    return { notes: prior || null, changed: false, overflow: true };
  }
  if (next === prior) {
    return { notes: prior || null, changed: false, overflow: false };
  }
  return { notes: next || null, changed: true, overflow: false };
}
