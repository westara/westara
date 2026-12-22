/**
 * Edit-sheet name for a booking.
 * An import keeps a stored bank purpose. A hand-entered row is one name:
 * a fraction the card-slip cutter sliced off is folded back into Von.
 */

import {
  composeBankBookingPayee,
  extractBookingHeadline,
  isGenericBookingType,
  parseBankBookingPayee,
  remainderAfterHeadline,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import { saveBudgetBookingNote } from "@/lib/captain/budget/budget-booking-note-shared";
import {
  deriveCardMerchant,
  extractCardMerchantFromRemittance,
} from "@/lib/captain/budget/derive-card-merchant-shared";

export function budgetBookingIsImported(
  importHash: string | null | undefined,
): boolean {
  return Boolean(importHash?.trim());
}

function titleContainsMemo(title: string, memo: string): boolean {
  if (memo.length < 4) return false;
  return title.toLowerCase().includes(memo.toLowerCase());
}

const SLOGAN_CUT = /sagt\s+danke\b/i;

/**
 * `…1` + `4 Jährl…` was one `1/4` before the slip cutter ran.
 * A contract number (`4821`) plus a dated purpose (`01.04.2026`) is not that.
 */
function fractionSlice(title: string, memo: string): string | null {
  if (!/(?:^|\D)\d$/.test(title)) return null;
  if (!/^\d\s+\p{L}/u.test(memo)) return null;
  return `${title}/${memo}`;
}

/** Memo is the tail of a fraction already typed back into the name. */
function memoRepeatsFractionTail(title: string, memo: string): boolean {
  if (memo.length < 4) return false;
  const at = title.toLowerCase().indexOf(memo.toLowerCase());
  if (at < 0) return false;
  return /\/$/.test(title.slice(0, at));
}

function roundTrips(full: string, title: string, memo: string): boolean {
  const headline = extractBookingHeadline(full);
  const rest = remainderAfterHeadline(full, headline);
  return headline === title && rest === memo;
}

/** Slogan cutter won, so the stored tail sat after “sagt Danke”, not after `/`. */
function sloganCutWins(full: string): boolean {
  const cleaned = full.replace(/\s+/g, " ").trim();
  const slogan = SLOGAN_CUT.exec(cleaned);
  if (!slogan) return false;
  return slogan.index + slogan[0].length < cleaned.length;
}

/** `//` scheme cutter won. A single street slash is a different cut. */
function schemeCutWins(full: string): boolean {
  const scheme = full.replace(/\s+/g, " ").trim().search(/\/\//);
  return scheme >= 2;
}

function foldStreetSlice(title: string, memo: string): string | null {
  for (const full of [`${title}/${memo}`, `${title} / ${memo}`]) {
    if (!roundTrips(full, title, memo)) continue;
    if (sloganCutWins(full)) {
      const dotted = `${title}. ${memo}`;
      if (roundTrips(dotted, title, memo)) return dotted;
      continue;
    }
    if (schemeCutWins(full)) continue;
    return full;
  }
  return null;
}

/** Hand-entered payee, with a cutter tail folded back into the name. */
export function repairHandEnteredPayee(
  payee: string | null | undefined,
): string {
  const stored = parseBankBookingPayee(payee);
  const title = stored.title;
  const memo = stored.memo;
  if (!title) return "";
  if (!memo) return title;
  if (titleContainsMemo(title, memo) || memoRepeatsFractionTail(title, memo)) {
    return title;
  }
  const fraction = fractionSlice(title, memo);
  if (fraction) return fraction;
  return foldStreetSlice(title, memo) ?? `${title} ${memo}`;
}

export type BudgetBookingEditPayee = {
  payee: string;
  /** Empty when this row has no separate bank purpose to show. */
  bankMemo: string;
};

export function budgetBookingEditPayee(input: {
  payee: string | null | undefined;
  importHash: string | null | undefined;
}): BudgetBookingEditPayee {
  if (!budgetBookingIsImported(input.importHash)) {
    return { payee: repairHandEnteredPayee(input.payee), bankMemo: "" };
  }
  const stored = parseBankBookingPayee(input.payee);
  const title = stored.title;
  const memo = stored.memo;
  if (!title) return { payee: "", bankMemo: "" };

  // Display-only: processor Empfänger + POS slip → shop name in the field.
  const derived = deriveCardMerchant({
    counterpartyName: title,
    remittance: memo,
  });
  if (derived) {
    const rawHead = memo ? extractCardMerchantFromRemittance(memo) : null;
    const leftover =
      memo && rawHead ? remainderAfterHeadline(memo, rawHead) : memo;
    return {
      payee: derived,
      bankMemo: leftover && !isGenericBookingType(leftover) ? leftover : "",
    };
  }

  if (!memo || isGenericBookingType(memo)) {
    return { payee: title, bankMemo: "" };
  }
  if (fractionSlice(title, memo) || memoRepeatsFractionTail(title, memo)) {
    return {
      payee: fractionSlice(title, memo) ?? title,
      bankMemo: "",
    };
  }
  return { payee: title, bankMemo: memo };
}

/** Save Von as typed. Only an import glues a real bank purpose back on. */
export function composeBudgetBookingEditPayee(input: {
  payee: string;
  bankMemo: string;
  importHash: string | null | undefined;
}): string {
  if (!budgetBookingIsImported(input.importHash)) {
    return composeBankBookingPayee(input.payee, null);
  }
  return composeBankBookingPayee(input.payee, input.bankMemo);
}

export function prepareBudgetBookingEditSave(input: {
  payee: string;
  bankMemo: string;
  importHash: string | null | undefined;
  notes: string | null | undefined;
  noteDraft: string;
}): {
  payee: string;
  notePatch: { notes?: string | null };
  noteChanged: boolean;
  noteOverflow: boolean;
} {
  const note = saveBudgetBookingNote(input.notes, input.noteDraft);
  return {
    payee: composeBudgetBookingEditPayee(input),
    notePatch: note.changed ? { notes: note.notes } : {},
    noteChanged: note.changed,
    noteOverflow: note.overflow,
  };
}
