/**
 * What a file import stores as booking text, and what of it Ask may see.
 *
 * The import keeps two texts per line: the short one (`payee`: the name, or
 * name + purpose on one line for transfers and cash) and the full one
 * (`slotMatchText`: name, newline, purpose). Rules, transfer detection,
 * duplicate checks and Grok read the short one. Only the stored row gets the
 * full one, so the purpose shows in the list.
 */

import { clampCategorizeDescription } from "@/lib/captain/ai/bank-csv-analysis-shared";
import { isBankCsvImportHash } from "@/lib/captain/ai/bank-csv-types-shared";
import {
  BANK_BOOKING_MEMO_SEPARATOR,
  composeBankBookingPayee,
  healBankBookingPayee,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  type BookingBankDetails,
  bookingBankDetails,
  bookingPurposeSummary,
} from "@/lib/captain/budget/booking-bank-details-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";

/**
 * Texts to write for a file line. The full text replaces the short one it
 * came from. A rule that renamed the line keeps its name, and the full bank
 * text goes to the frozen original. Anything else stays as it is.
 */
export function bankCsvStoredTexts(input: {
  payee: string;
  bankPayee: string | null;
  fullText: string | null | undefined;
}): { payee: string; bankPayee: string | null } {
  const { payee, bankPayee } = input;
  const full = input.fullText?.trim();
  if (!full) return { payee, bankPayee };
  const short = clampCategorizeDescription(full).trim();
  const booking = healBankBookingPayee(full);
  const stored = composeBankBookingPayee(booking.title, booking.memo);
  if (payee.trim() === short) return { payee: stored, bankPayee };
  if (bankPayee?.trim() === short) return { payee, bankPayee: stored };
  return { payee, bankPayee };
}

/** File-import rows go to Ask with the short text only, never the purpose. */
export function askVisibleBookingRow<
  T extends { payee: string; importHash?: string | null },
>(row: T): T {
  if (!isBankCsvImportHash(row.importHash)) return row;
  if (!row.payee.includes(BANK_BOOKING_MEMO_SEPARATOR)) return row;
  return { ...row, payee: clampCategorizeDescription(row.payee) };
}

/** A review line as the list will show it after saving. */
export function bankCsvReviewDisplay(row: {
  description: string;
  slotMatchText?: string;
}): {
  title: string;
  memo: string | null;
  fullText: string;
  details: BookingBankDetails | null;
} {
  const { payee } = bankCsvStoredTexts({
    payee: row.description ?? "",
    bankPayee: null,
    fullText: row.slotMatchText,
  });
  const { title, memo } = budgetInboxPayeeDisplay(payee);
  return {
    title,
    memo: bookingPurposeSummary(memo),
    fullText: payee.replace(BANK_BOOKING_MEMO_SEPARATOR, " · ").trim(),
    details: bookingBankDetails({ title, memo, payee }),
  };
}
