/**
 * Where the booking table sits in a bank CSV, how banks write dates and
 * amounts, and why a file cannot be read. Pure text helpers, no bank names.
 */

export type BankCsvDelimiter = "," | ";" | "\t";

export type BankCsvIssueCode =
  /** Nothing in the file. */
  | "empty"
  /** No line with column names for date and amount. */
  | "no_table"
  /** Column names found, but none for the amount. */
  | "no_amount"
  /** Column names found, but no date column or no readable date. */
  | "no_date"
  /** Column names found, no booking below them. */
  | "no_rows"
  /** Amount column found, no readable amount in it. */
  | "no_amount_values"
  /** Broken archive or broken XML. */
  | "corrupted";

export type BankCsvIssue = {
  code: BankCsvIssueCode;
  /**
   * Column names of the best matching line, safe to send in a format report.
   * Never a booking: a line with a date, an amount or a long number is
   * not a line of column names.
   */
  columns: string[];
};

/** Opening lines of DKB, ING and comdirect exports stay well below this. */
const TABLE_SEARCH_LINES = 40;
const COLUMN_NAME_MAX = 60;
const COLUMN_REPORT_MAX = 40;

const DATE_COLUMNS = new Set([
  "buchung",
  "datum",
  "date",
  "valuta",
  "wertstellung",
]);

export function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && ch === delimiter) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function detectDelimiter(headerLine: string): BankCsvDelimiter {
  const counts = {
    ",": (headerLine.match(/,/g) ?? []).length,
    ";": (headerLine.match(/;/g) ?? []).length,
    "\t": (headerLine.match(/\t/g) ?? []).length,
  };
  if (counts[";"] >= counts[","] && counts[";"] >= counts["\t"]) return ";";
  if (counts["\t"] > counts[","]) return "\t";
  return ",";
}

function cleanColumnName(cell: string): string {
  return cell
    .replace(/^\uFEFF/, "")
    .replace(/^"|"$/g, "")
    .trim();
}

export function normalizeHeader(cell: string): string {
  return cleanColumnName(cell).toLowerCase();
}

function isDateColumn(name: string): boolean {
  return (
    DATE_COLUMNS.has(name) ||
    name.includes("buchungstag") ||
    name.endsWith("datum") ||
    name.endsWith(" date")
  );
}

function isAmountColumn(name: string): boolean {
  return (
    name.includes("betrag") ||
    name.includes("amount") ||
    name === "umsatz" ||
    name.startsWith("umsatz in ")
  );
}

/** Column names carry no dates, no amounts and no account numbers. */
function isColumnNameLine(cells: readonly string[]): boolean {
  const filled = cells.filter(Boolean);
  if (filled.length < 3) return false;
  return filled.every(
    (cell) => cell.length <= COLUMN_NAME_MAX && !/\d{3}|\d[.,/-]\d/.test(cell),
  );
}

export type BankCsvTable = {
  /** Index of the line with the column names. */
  index: number;
  delimiter: BankCsvDelimiter;
};

/** True when the cells are the column names of a booking table. */
export function isBookingTableHeader(cells: readonly string[]): boolean {
  if (!isColumnNameLine(cells)) return false;
  const names = cells.map(normalizeHeader);
  return names.some(isDateColumn) && names.some(isAmountColumn);
}

/** First line that names a date and an amount column, past any opening lines. */
export function findBookingTable(
  lines: readonly string[],
): BankCsvTable | null {
  const limit = Math.min(lines.length, TABLE_SEARCH_LINES);
  for (let index = 0; index < limit; index++) {
    const line = lines[index] ?? "";
    const delimiter = detectDelimiter(line);
    if (isBookingTableHeader(parseCsvLine(line, delimiter))) {
      return { index, delimiter };
    }
  }
  return null;
}

/** Why no booking table was found, with the closest line of column names. */
export function describeMissingTable(lines: readonly string[]): BankCsvIssue {
  let fallback: string[] = [];
  for (const line of lines.slice(0, TABLE_SEARCH_LINES)) {
    const cells = parseCsvLine(line, detectDelimiter(line));
    if (!isColumnNameLine(cells)) continue;
    const columns = reportableColumns(cells);
    const names = cells.map(normalizeHeader);
    if (names.some(isDateColumn)) return { code: "no_amount", columns };
    if (names.some(isAmountColumn)) return { code: "no_date", columns };
    if (columns.length > fallback.length) fallback = columns;
  }
  return { code: "no_table", columns: fallback };
}

export function reportableColumns(cells: readonly string[]): string[] {
  if (!isColumnNameLine(cells)) return [];
  return cells.map(cleanColumnName).filter(Boolean).slice(0, COLUMN_REPORT_MAX);
}

/**
 * Column by name: exact match first, then partial. "Lastschrift
 * Ursprungsbetrag" stands before "Betrag" in the Sparkasse export and is empty.
 */
export function columnIndex(
  headers: readonly string[],
  exact: readonly string[],
  partial: readonly string[] = exact,
): number {
  for (const name of exact) {
    const idx = headers.indexOf(name);
    if (idx >= 0) return idx;
  }
  for (const name of partial) {
    const idx = headers.findIndex((header) => header.includes(name));
    if (idx >= 0) return idx;
  }
  return -1;
}

/**
 * `18.12.26` → `18.12.2026`. DKB and Sparkasse write two-digit years.
 * Every other date stays as the bank wrote it, so stored import keys hold.
 */
export function expandBankCsvYear(raw: string): string {
  const match = raw.trim().match(/^(\d{1,2}\.\d{1,2}\.)(\d{2})$/);
  return match ? `${match[1]}20${match[2]}` : raw;
}

const GROUPED_BY_DOT = /^\d{1,3}(\.\d{3})+$/;
const GROUPED_BY_COMMA = /^\d{1,3}(,\d{3})+$/;

/**
 * Signed amount from a bank cell, or null when there is none.
 *
 * With both separators the later one is the decimal mark. With one kind only,
 * `loneDot` settles `1.234`: thousands in German exports, decimals elsewhere.
 * A lone comma is a decimal mark in both.
 */
export function parseBankCsvAmount(
  raw: string,
  loneDot: "grouping" | "decimal",
): number | null {
  const text = raw.replace(/["\s']/g, "").replace(/\u2212/g, "-");
  const digits = text.replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!/\d/.test(digits)) return null;

  const lastComma = digits.lastIndexOf(",");
  const lastDot = digits.lastIndexOf(".");
  let plain: string;
  if (lastComma >= 0 && lastDot >= 0) {
    plain =
      lastComma > lastDot
        ? digits.replace(/\./g, "").replace(",", ".")
        : digits.replace(/,/g, "");
  } else if (lastComma >= 0) {
    plain =
      digits.indexOf(",") !== lastComma && GROUPED_BY_COMMA.test(digits)
        ? digits.replace(/,/g, "")
        : digits.replace(",", ".");
  } else if (lastDot >= 0) {
    const grouped =
      GROUPED_BY_DOT.test(digits) &&
      (loneDot === "grouping" || digits.indexOf(".") !== lastDot);
    plain = grouped ? digits.replace(/\./g, "") : digits;
  } else {
    plain = digits;
  }

  const value = Number(plain);
  if (!Number.isFinite(value)) return null;
  const negative =
    text.startsWith("-") || text.endsWith("-") || text.includes("(");
  return negative && value > 0 ? -value : value;
}

/** Announced, not booked yet. Banks drop or change these later. */
export function isPendingBankCsvRow(
  cells: readonly string[],
  headers: readonly string[],
  date: string,
): boolean {
  if (/^offen$/i.test(date.trim())) return true;
  return headers.some(
    (header, idx) =>
      (header === "status" || header === "info") &&
      /vorgemerkt/i.test(cells[idx] ?? ""),
  );
}
