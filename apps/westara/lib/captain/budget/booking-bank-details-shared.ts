/** What the bank said about a booking, for the details under a row. */

import { parseBankBookingPayee } from "@/lib/captain/budget/bank-booking-identity-shared";

export type BookingBankDetails = {
  /** Name as the bank wrote it, when the row shows another one. */
  bankName: string | null;
  /** Payment purpose, one line per SEPA field. */
  purposeLines: string[];
};

/** SEPA fields banks glue into the purpose (`EREF+…`, `MREF: …`). */
const SEPA_FIELD =
  /\s*(?<![A-Z])(?=(?:EREF|KREF|MREF|CRED|DEBT|SVWZ|ABWA|ABWE)[+:])/g;

export function bookingPurposeLines(memo: string | null | undefined): string[] {
  return (memo ?? "")
    .split("\n")
    .flatMap((line) => line.split(SEPA_FIELD))
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** References for machines. The row leaves them to the opened details. */
const SEPA_REFERENCE = /^(?:EREF|KREF|MREF|CRED|DEBT)[+:]/;

/** Second line of a row: what the payment was for, without bank codes. */
export function bookingPurposeSummary(
  memo: string | null | undefined,
): string | null {
  const text = bookingPurposeLines(memo)
    .filter((line) => !SEPA_REFERENCE.test(line))
    .map((line) => line.replace(/^SVWZ[+:]\s*/, ""))
    .filter(Boolean)
    .join(" ");
  return text || null;
}

/**
 * Null when the bank said nothing beyond the name on the row. `memo` is the
 * second line the row already shows.
 */
export function bookingBankDetails(input: {
  /** Name the row shows. */
  title: string;
  memo: string | null;
  payee: string | null | undefined;
  bankPayee?: string | null;
}): BookingBankDetails | null {
  const original = parseBankBookingPayee(
    input.bankPayee?.trim() || input.payee,
  );
  // A renamed booking keeps the bank's own purpose on the original text.
  const purposeLines = bookingPurposeLines(input.memo ?? original.memo);
  const renamed = Boolean(input.bankPayee?.trim());
  if (purposeLines.length === 0 && !renamed) return null;
  const bankName =
    original.title && original.title !== input.title ? original.title : null;
  if (!bankName && purposeLines.length === 0) return null;
  return { bankName, purposeLines };
}
