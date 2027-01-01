/**
 * Which logbook rows of a Portemonnaie the captain may correct on /cash.
 * Openings always. Arrivals and exits only when typed by hand: a row with a
 * reference belongs to a withdrawal or a deposit. A row from a file, or a
 * deposit whose withdrawal is gone, can only be removed.
 */

import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";

const MANUAL_CASH_TYPES = new Set([
  "transfer_in",
  "transfer_out",
  "dividend",
  "fee",
]);

export type CashLedgerEditKind = "opening" | "movement" | "remove";

/** The bank booking behind a deposit: deleted, or spending again. */
export function depositOutlivedBooking(
  booking: { category: string; splitRole?: string | null } | null,
): boolean {
  if (!booking) return true;
  return (
    !booking.splitRole && !isBudgetAccountTransferCategory(booking.category)
  );
}

export function cashLedgerEditKind(
  row: {
    transactionType: string;
    externalRef?: string | null;
    importHash?: string | null;
  },
  /** The deposit has no withdrawal behind it any more. */
  outlivedBooking = false,
): CashLedgerEditKind | null {
  if (row.transactionType === "opening_balance") return "opening";
  if (!MANUAL_CASH_TYPES.has(row.transactionType)) return null;
  if (row.externalRef?.trim()) return outlivedBooking ? "remove" : null;
  if (row.importHash?.trim()) return "remove";
  return "movement";
}

/** An opening may be 0. A movement needs an amount. Cent precision. */
export function cashLedgerAmountAllowed(
  kind: CashLedgerEditKind,
  amount: number,
): boolean {
  if (kind === "remove") return false;
  if (!Number.isFinite(amount) || amount < 0) return false;
  return kind === "opening" || Math.round(amount * 100) > 0;
}

/**
 * Day before the first entry, or yesterday for an empty wallet. An opening
 * holds for the end of its day and everything after it is counted on top.
 */
export function cashOpeningDefaultDate(
  today: string,
  firstEntry?: string | null,
): string {
  const first = firstEntry?.slice(0, 10);
  const day = new Date(`${first && first < today ? first : today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

/**
 * Euros in the wallet once an entry holds another amount. Null for a new entry
 * and for a changed day: a new day can change which expenses count.
 */
export function cashStandAfterEdit(input: {
  stand: number;
  entry: { signed: number; origin: string; date: string } | null;
  amount: number | null;
  date: string;
}): number | null {
  const { stand, entry, amount, date } = input;
  if (!entry || amount == null || date !== entry.date.slice(0, 10)) return null;
  const signed = entry.origin === "out" ? -amount : amount;
  return Math.round((stand - entry.signed + signed) * 100) / 100;
}
