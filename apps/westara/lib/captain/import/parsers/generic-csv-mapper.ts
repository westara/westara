/**
 * Generic CSV parser with auto-detect and optional column mapping.
 */

import {
  parseGermanShareQuantity,
  parseNumber,
} from "@/lib/captain/import/import-parse-shared";
import type { BrokerTransactionRow } from "@/lib/captain/import/parsers/broker-workbook-shared";
import { parseBrokerDate } from "@/lib/captain/import/parsers/parse-date-shared";

export type CsvColumnRole =
  | "date"
  | "type"
  | "symbol"
  | "name"
  | "isin"
  | "wkn"
  | "qty"
  | "price"
  | "amount"
  | "fee"
  | "tax"
  | "currency"
  | "account"
  | "exchange"
  | "notes"
  | "externalRef"
  | "skip";

export type CsvColumnMapping = Partial<Record<CsvColumnRole, string>>;

export type ParsedCsvTable = {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
  headerRowIndex: number;
};

export type ParseCsvTextOptions = {
  /** Skip preamble rows until a header containing all markers is found. */
  headerMarkers?: string[];
  delimiter?: string;
};

const COLUMN_ALIASES: Record<CsvColumnRole, string[]> = {
  date: [
    "date",
    "datum",
    "buchungstag",
    "handelstag",
    "valuta",
    "transaction date",
  ],
  type: [
    "type",
    "typ",
    "art",
    "geschäftsart",
    "geschaeftsart",
    "transaktionsart",
    "transaction type",
    "vorgang",
  ],
  symbol: ["symbol", "ticker", "kürzel", "kuerzel", "instrument"],
  name: [
    "name",
    "bezeichnung",
    "wertpapierbezeichnung",
    "wertpapiername",
    "wertpapier",
    "security",
    "details",
    "product",
    "asset name",
  ],
  isin: ["isin"],
  wkn: ["wkn", "wertpapierkennnummer"],
  qty: [
    "qty",
    "quantity",
    "shares",
    "stück",
    "stueck",
    "stück/nominal",
    "stueck/nominal",
    "nominal",
    "units",
    "number of shares",
  ],
  price: [
    "price",
    "kurs",
    "rate",
    "unit price",
    "ausführungskurs",
    "ausfuehrungskurs",
  ],
  amount: [
    "amount",
    "betrag",
    "kurswert",
    "kurswert inkl",
    "total",
    "value",
    "net amount",
    "abrechnungsbetrag",
    // Match exact "amount" before "amount eur" via equality in autoDetect.
  ],
  fee: [
    "fee",
    "fees",
    "spesen",
    "spesen in eur",
    "gebühr",
    "gebuehr",
    "commission",
    "provision",
  ],
  tax: ["tax", "steuern", "steuern in eur", "quellensteuer", "withholding"],
  currency: ["currency", "währung", "waehrung", "ccy"],
  account: ["account", "konto", "depot", "portfolio"],
  exchange: ["exchange", "börse", "boerse", "venue", "market"],
  notes: ["notes", "note", "comment", "verwendungszweck", "description"],
  externalRef: [
    "external ref",
    "external_ref",
    "position id",
    "positionid",
    "position_id",
    "order id",
    "orderid",
    "order_id",
    "transaction id",
    "transactionid",
    "transaction_id",
    "reference",
    "ref",
    "auftragsnummer",
    "ordernummer",
  ],
  skip: [],
};

function normalizeHeader(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .replace(/ß/g, "ss");
}

/** Giro booking-type columns are not trade types. `art` would swallow Umsatzart. */
function isBankBookingTypeHeader(normalized: string): boolean {
  return (
    normalized.includes("umsatzart") ||
    normalized.includes("buchungstext") ||
    normalized.includes("kartenart")
  );
}

/** Own-account labels are not a security name. Wertpapierbezeichnung still is. */
function isBankAccountLabelHeader(normalized: string): boolean {
  return (
    normalized.includes("auftragskonto") ||
    normalized.includes("zahlungsbeteiligter") ||
    normalized.includes("empfaenger") ||
    normalized.includes("auftraggeber") ||
    normalized.includes("beguenstigter") ||
    normalized.includes("zahlungspflichtiger")
  );
}

function skipAutoMapHeader(role: CsvColumnRole, normalized: string): boolean {
  if (role === "type" && isBankBookingTypeHeader(normalized)) return true;
  if (role === "name" && isBankAccountLabelHeader(normalized)) return true;
  return false;
}

function splitCsvLines(text: string): string[] {
  return text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function detectCsvDelimiter(text: string, sampleLine?: string): string {
  const firstLine =
    sampleLine ??
    splitCsvLines(text).find((line) => line.trim().length > 0) ??
    "";
  const semicolons = (firstLine.match(/;/g) ?? []).length;
  const commas = (firstLine.match(/,/g) ?? []).length;
  const tabs = (firstLine.match(/\t/g) ?? []).length;
  if (tabs >= semicolons && tabs >= commas && tabs > 0) return "\t";
  if (semicolons >= commas && semicolons > 0) return ";";
  return ",";
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (char === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += char;
  }
  cells.push(current.trim());
  return cells;
}

export function findCsvHeaderRowIndex(
  lines: string[],
  markers: string[] = ["wertpapierart", "wkn", "geschaeftsart"],
): number {
  for (let i = 0; i < lines.length; i += 1) {
    const normalized = normalizeHeader(lines[i]);
    if (markers.every((marker) => normalized.includes(marker))) {
      return i;
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const cells = parseCsvLine(lines[i], detectCsvDelimiter(lines[i]));
    const normalizedCells = cells.map((cell) => normalizeHeader(cell));
    const hasDate = normalizedCells.some(
      (cell) => cell === "datum" || cell === "date" || cell === "buchungstag",
    );
    const hasType = normalizedCells.some(
      (cell) =>
        cell.includes("geschaeftsart") ||
        cell.includes("transaktionsart") ||
        cell === "type" ||
        cell === "vorgang",
    );
    if (cells.length >= 5 && hasDate && hasType) {
      return i;
    }
  }

  return 0;
}

export function parseCsvText(
  text: string,
  options?: ParseCsvTextOptions,
): ParsedCsvTable {
  const lines = splitCsvLines(text);
  if (lines.length < 2) {
    throw new Error("CSV must include a header row and at least one data row");
  }

  const headerRowIndex = options?.headerMarkers?.length
    ? findCsvHeaderRowIndex(lines, options.headerMarkers)
    : findCsvHeaderRowIndex(lines);

  const headerLine = lines[headerRowIndex];
  const delimiter = options?.delimiter ?? detectCsvDelimiter(text, headerLine);
  const headers = parseCsvLine(headerLine, delimiter).map((header) =>
    header.trim(),
  );
  const rows: Record<string, string>[] = [];

  for (const line of lines.slice(headerRowIndex + 1)) {
    const cells = parseCsvLine(line, delimiter);
    if (cells.every((cell) => !cell)) continue;
    const row: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      const header = headers[i];
      if (!header) continue;
      row[header] = cells[i] ?? "";
    }
    rows.push(row);
  }

  if (rows.length === 0) {
    throw new Error("CSV must include a header row and at least one data row");
  }

  return { headers, rows, delimiter, headerRowIndex };
}

export function autoDetectColumnMapping(headers: string[]): CsvColumnMapping {
  const mapping: CsvColumnMapping = {};
  const used = new Set<string>();

  for (const [role, aliases] of Object.entries(COLUMN_ALIASES) as Array<
    [CsvColumnRole, string[]]
  >) {
    if (role === "skip") continue;
    // Prefer exact header matches first so "Amount" wins over "Amount EUR".
    for (const header of headers) {
      if (used.has(header)) continue;
      const normalized = normalizeHeader(header);
      if (skipAutoMapHeader(role, normalized)) continue;
      if (aliases.some((alias) => normalized === alias)) {
        mapping[role] = header;
        used.add(header);
        break;
      }
    }
    if (mapping[role]) continue;
    for (const header of headers) {
      if (used.has(header)) continue;
      const normalized = normalizeHeader(header);
      if (skipAutoMapHeader(role, normalized)) continue;
      // Avoid binding base-amount columns to native "amount".
      if (
        role === "amount" &&
        (normalized === "amount eur" ||
          normalized === "amount base" ||
          normalized.includes("amount eur") ||
          normalized.includes("amount base"))
      ) {
        continue;
      }
      if (
        aliases.some(
          (alias) => normalized === alias || normalized.includes(alias),
        )
      ) {
        mapping[role] = header;
        used.add(header);
        break;
      }
    }
  }

  return mapping;
}

function mapGenericType(raw: string): string {
  const v = raw.trim().toLowerCase();
  if (
    v.includes("buy") ||
    v.includes("kauf") ||
    v.includes("open") ||
    v.includes("kaeufer")
  ) {
    return "Buy";
  }
  if (
    v.includes("sell") ||
    v.includes("verkauf") ||
    v.includes("verkaeu") ||
    v.includes("close")
  ) {
    return "Sell";
  }
  if (v.includes("div")) return "Dividend";
  if (
    v.includes("deposit") ||
    v.includes("einzahlung") ||
    v.includes("transfer in")
  ) {
    return "Transfer In";
  }
  if (
    v.includes("withdraw") ||
    v.includes("auszahlung") ||
    v.includes("transfer out")
  ) {
    return "Transfer Out";
  }
  if (v.includes("fee") || v.includes("gebühr") || v.includes("spesen")) {
    return "Fee";
  }
  // Empty type is not a buy — caller skips the row. Unknown non-empty labels
  // pass through for later validation (mapTransactionType).
  const trimmed = raw.trim();
  return trimmed || "";
}

function fieldValue(
  row: Record<string, string>,
  mapping: CsvColumnMapping,
  role: CsvColumnRole,
): string {
  const header = mapping[role];
  if (!header) return "";
  return row[header] ?? "";
}

export function parseGenericCsv(
  text: string,
  options?: {
    mapping?: CsvColumnMapping;
    defaultAccount?: string;
    cashMode?: boolean;
    headerMarkers?: string[];
  },
): {
  rows: BrokerTransactionRow[];
  mapping: CsvColumnMapping;
  headers: string[];
} {
  const table = parseCsvText(text, {
    headerMarkers: options?.headerMarkers,
  });
  const mapping = {
    ...autoDetectColumnMapping(table.headers),
    ...options?.mapping,
  };

  if (!mapping.date) {
    throw new Error("Could not detect a date column — map it manually");
  }
  if (!mapping.type && !options?.cashMode) {
    throw new Error(
      "Could not detect a transaction type column — map it manually",
    );
  }

  const out: BrokerTransactionRow[] = [];

  for (const row of table.rows) {
    const date = parseBrokerDate(fieldValue(row, mapping, "date"));
    if (!date) continue;

    const typeRaw = fieldValue(row, mapping, "type");
    const mappedType = options?.cashMode
      ? mapCashCsvType(typeRaw, fieldValue(row, mapping, "amount"))
      : mapGenericType(typeRaw);
    // Blank Type cells used to default to Buy (silent wrong trades).
    if (!options?.cashMode && !mappedType.trim()) continue;

    const isin = fieldValue(row, mapping, "isin");
    const wkn = fieldValue(row, mapping, "wkn");
    const name = fieldValue(row, mapping, "name");
    let symbol = fieldValue(row, mapping, "symbol");
    if (!symbol) {
      symbol =
        isin ||
        wkn ||
        name.replace(/\s+/g, "").toUpperCase().slice(0, 12) ||
        "EUR";
    }

    const qty = parseGermanShareQuantity(fieldValue(row, mapping, "qty"));
    const price = parseNumber(fieldValue(row, mapping, "price"));
    const amount = parseNumber(fieldValue(row, mapping, "amount"));

    out.push({
      Date: date,
      Account:
        fieldValue(row, mapping, "account") ||
        options?.defaultAccount ||
        (options?.cashMode ? "Bank Cash" : "Imported Broker"),
      Symbol: options?.cashMode ? "EUR" : symbol,
      Name: options?.cashMode ? "Cash" : name || symbol,
      Type: mappedType,
      Qty: options?.cashMode ? 0 : (qty ?? 0),
      Price: price,
      Amount: amount != null ? Math.abs(amount) : undefined,
      Fee: parseNumber(fieldValue(row, mapping, "fee")) ?? 0,
      Tax: parseNumber(fieldValue(row, mapping, "tax")) ?? 0,
      Currency: fieldValue(row, mapping, "currency") || "EUR",
      Exchange: fieldValue(row, mapping, "exchange") || undefined,
      ISIN: isin || undefined,
      WKN: wkn || undefined,
      Notes: fieldValue(row, mapping, "notes") || undefined,
      "External Ref": fieldValue(row, mapping, "externalRef") || undefined,
    });
  }

  if (out.length === 0) {
    throw new Error("No importable rows found in CSV");
  }

  return { rows: out, mapping, headers: table.headers };
}

function mapCashCsvType(typeRaw: string, amountRaw: string): string {
  const v = typeRaw.trim().toLowerCase();
  if (
    v.includes("expense") ||
    v.includes("ausgabe") ||
    v.includes("lastschrift")
  ) {
    return "Transfer Out";
  }
  if (
    v.includes("income") ||
    v.includes("einnahme") ||
    v.includes("gutschrift")
  ) {
    return "Transfer In";
  }
  const amount = parseNumber(amountRaw);
  if (amount != null && amount < 0) return "Transfer Out";
  return "Transfer In";
}

export const GENERIC_CSV_TEMPLATE = [
  "Date,Type,Symbol,Name,Qty,Price,Amount,Fee,Currency",
  "2026-01-15,Buy,AAPL,Apple Inc,10,150.00,1500.00,1.00,USD",
  "2026-02-20,Dividend,AAPL,Apple Inc,0,0,25.00,0,EUR",
].join("\n");
