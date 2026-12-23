/**
 * The account balance some banks print above their booking table.
 *
 * DKB        "Kontostand vom 21.12.2026:";"4.212,88 €"
 * ING        Saldo;4.212,88;EUR            (as of the day the file was made)
 * comdirect  "Neuer Kontostand";"4.212,88 EUR"   (after the last booking listed)
 *
 * Only a printed figure counts. A balance is never worked out from bookings:
 * without such a line the result is null and the captain is asked.
 */

import {
  expandBankCsvYear,
  parseBankCsvAmount,
  parseCsvLine,
} from "@/lib/captain/ai/bank-csv-layout-shared";
import { parseGermanDateInput } from "@/lib/captain/core/date-input-shared";

export type BankCsvPrintedBalance = {
  /** Signed EUR amount. Negative is an overdraft. */
  amount: number;
  /** ISO day the balance is valid for. */
  asOfDate: string;
};

/** "Alter Kontostand", "Verfügbarer Saldo" and the like never match. */
const BALANCE_LABEL =
  /^(?:(?:neuer|aktueller)\s+)?(?:kontostand|saldo)(?:\s+(?:vom|am|per|zum)\s+(\d{1,2}\.\d{1,2}\.\d{2,4}))?\s*:?$/i;
const FILE_MADE_ON = /datei erstellt am:?\s*(\d{1,2}\.\d{1,2}\.\d{2,4})/i;
const DATE_LABEL = /^datum\s*:?$/i;
const CURRENCY_CODE = /\b([A-Z]{3})\b/;

function isoDay(raw: string | undefined): string | null {
  return raw ? parseGermanDateInput(expandBankCsvYear(raw.trim())) : null;
}

/** EUR unless the amount cell or the one after it names another currency. */
function isEuroAmount(cells: readonly string[]): boolean {
  const code =
    cells[1]?.match(CURRENCY_CODE)?.[1] ?? cells[2]?.match(/^([A-Z]{3})$/)?.[1];
  return code === undefined || code === "EUR";
}

/**
 * Balance from the lines above the booking table. `lastBookingDate` dates a
 * balance the bank printed without a day. Two different figures give null.
 */
export function readBankCsvPrintedBalance(
  openingLines: readonly string[],
  delimiter: "," | ";" | "\t",
  lastBookingDate: string | null,
): BankCsvPrintedBalance | null {
  let madeOn: string | null = null;
  const found: { amount: number; asOfDate: string | null }[] = [];
  for (const line of openingLines) {
    madeOn ??= isoDay(line.match(FILE_MADE_ON)?.[1]);
    const cells = parseCsvLine(line, delimiter).map((cell) => cell.trim());
    if (DATE_LABEL.test(cells[0] ?? "")) madeOn ??= isoDay(cells[1]);
    const label = (cells[0] ?? "").match(BALANCE_LABEL);
    if (!label || !isEuroAmount(cells)) continue;
    const amount = parseBankCsvAmount(cells[1] ?? "", "grouping");
    if (amount == null) continue;
    found.push({ amount, asOfDate: isoDay(label[1]) });
  }
  const [first] = found;
  if (!first || found.some((entry) => entry.amount !== first.amount)) {
    return null;
  }
  const asOfDate = first.asOfDate ?? madeOn ?? lastBookingDate;
  return asOfDate ? { amount: first.amount, asOfDate } : null;
}
