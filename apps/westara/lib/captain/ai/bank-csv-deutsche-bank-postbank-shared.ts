/** Deutsche Bank / Postbank CSV profile (unverified): header, amount, preamble, footer. */

import {
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";
import {
  normalizeHeader,
  parseBankCsvAmount,
  parseCsvLine,
} from "@/lib/captain/ai/bank-csv-layout-shared";
import type { BankCsvFormat } from "@/lib/captain/ai/bank-csv-parsers";
import type { BankCsvPrintedBalance } from "@/lib/captain/ai/bank-csv-printed-balance-shared";

/**
 * Profiles built from public format descriptions only (Firefly III
 * import-configurations de/deutschebank, BananaAccounting/Germany
 * deutschebank_import_bank_statement_csv test cases, fintl, bookiemoney).
 * Unverified until tested with a real export. UI/registry code may read this.
 */
export const BANK_CSV_UNVERIFIED_FORMATS: readonly BankCsvFormat[] = [
  "deutsche-bank",
  "postbank",
];

/**
 * Deutsche Bank / Postbank / Norisbank share one export. The header names no
 * bank: every column below must be present, or the file is not this profile.
 * Current layout (18 columns): "IBAN / Kontonummer". Older layout (19): "IBAN"
 * plus "Abweichender Auftraggeber"; its "Betrag" is empty (Soll/Haben only).
 */
export function isDeutscheBankPostbankHeader(
  headers: readonly string[],
): boolean {
  const has = (...names: string[]) => names.some((n) => headers.includes(n));
  return (
    has("buchungstag") &&
    has("wert") &&
    has("umsatzart") &&
    has("begünstigter / auftraggeber", "beguenstigter / auftraggeber") &&
    has("verwendungszweck") &&
    has("soll") &&
    has("haben") &&
    has("währung", "wahrung") &&
    (has("iban / kontonummer") ||
      (has("iban") && has("abweichender auftraggeber")))
  );
}

export function isDeutscheBankPostbankFormat(format: BankCsvFormat): boolean {
  return format === "deutsche-bank" || format === "postbank";
}

/**
 * Amount of a Deutsche Bank / Postbank row. "Betrag" is signed when filled;
 * older files fill only Soll (negative) or Haben (positive). Anything unclear
 * is unreadable: both Soll and Haben, none at all, or Betrag against the split.
 */
export function deutscheBankAmount(
  cells: string[],
  headers: string[],
): number | null {
  const read = (name: string): number | null | "empty" => {
    const raw = (cells[headers.indexOf(name)] ?? "").trim() || null;
    return raw === null ? "empty" : parseBankCsvAmount(raw, "grouping");
  };
  const betrag = read("betrag");
  const soll = read("soll");
  const haben = read("haben");
  if (betrag === null || soll === null || haben === null) return null;
  if (soll !== "empty" && haben !== "empty") return null;
  let split: number | null = null;
  if (soll !== "empty") split = -Math.abs(soll);
  else if (haben !== "empty") {
    if (haben < 0) return null;
    split = haben;
  }
  if (betrag === "empty") return split;
  if (split !== null && Math.sign(split) !== Math.sign(betrag)) return null;
  return betrag;
}

/** `1.3.2025` → `01.03.2025`. Anything else stays as written. */
export function padGermanDate(raw: string): string {
  const m = raw.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  return m
    ? `${m[1]?.padStart(2, "0")}.${m[2]?.padStart(2, "0")}.${m[3]}`
    : raw;
}

const DB_ACCOUNT_LINE = ["konto", "filial-/kontonummer", "iban", "währung"];

/**
 * Own account from the lines above the table: the line under
 * "Konto;Filial-/Kontonummer;IBAN;Währung" holds name, number, own IBAN.
 * Postbank is told from Deutsche Bank by that account name only.
 */
export function readDeutscheBankPreamble(
  openingLines: readonly string[],
  delimiter: "," | ";" | "\t",
): { postbank: boolean; iban: string | null; accountName: string | null } {
  const at = openingLines.findIndex((line) => {
    const names = parseCsvLine(line, delimiter).map(normalizeHeader);
    return DB_ACCOUNT_LINE.every((name, i) => names[i] === name);
  });
  const cells =
    at >= 0 ? parseCsvLine(openingLines[at + 1] ?? "", delimiter) : [];
  const accountName = (cells[0] ?? "").replace(/\s+/g, " ").trim() || null;
  const iban = normalizeIban(cells[2] ?? "");
  return {
    postbank: /postbank/i.test(accountName ?? ""),
    iban: iban && isValidIbanFormat(iban) ? iban : null,
    accountName,
  };
}

/** Footer "Kontostand;D.M.YYYY;;;amount;EUR": closing balance, not a booking. */
export function readDeutscheBankFooterBalance(
  cells: readonly string[],
  readDate: (date: string) => string | null,
): BankCsvPrintedBalance | null {
  if ((cells[5] ?? "").trim().toUpperCase() !== "EUR") return null;
  const amount = parseBankCsvAmount(cells[4] ?? "", "grouping");
  const day = readDate(cells[1] ?? "");
  return amount == null || !day ? null : { amount, asOfDate: day };
}
