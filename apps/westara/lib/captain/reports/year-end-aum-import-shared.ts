/** Client-safe year-end AUM CSV / Westara import JSON parsing. */

import { parseNumber } from "@/lib/captain/import/import-parse-shared";
import { decodeImportedFileBuffer } from "@/lib/captain/import/import-text-encoding-shared";
import {
  decodeWestaraImportDocument,
  type WestaraImportSheetRows,
} from "@/lib/captain/import/westara-import-document-shared";

export const YEAR_END_AUM_HELP_HREF = "/help?item=accounts-year-end-aum";

export type YearEndAumImportRow = {
  year: number;
  asOfDate: string;
  stocksEur: number | null;
  btcEur: number | null;
  cashEur: number | null;
  taxRefundEur: number | null;
  totalAum: number;
  sourceRow: number;
};

export type YearEndAumImportPreview = {
  rows: YearEndAumImportRow[];
  sheetName: string | null;
  errors: string[];
};

export type YearEndAumImportConflictPolicy = "update" | "skip";

export type YearEndAumImportCommitRow = YearEndAumImportRow & {
  action: "upsert" | "skip";
};

export type YearEndAumImportResult = {
  imported: number;
  updated: number;
  skipped: number;
  total: number;
};

export type YearEndAumImportPreviewSummary = {
  total: number;
  newCount: number;
  updateCount: number;
};

export type YearEndAumRowOverride = "upsert" | "skip";

export type YearEndAumRowOverrides = Record<number, YearEndAumRowOverride>;

/** Public example file for year-end bulk upload (also used in unit tests). */
export const YEAR_END_AUM_EXAMPLE_FILENAME = "year-end-aum-example.csv";
export const YEAR_END_AUM_EXAMPLE_CSV_PATH = `/examples/${YEAR_END_AUM_EXAMPLE_FILENAME}`;
export const YEAR_END_AUM_EXAMPLE_CSV = `Year,As Of Date,Stocks,BTC,Cash,Tax Refund,Total AUM
2022,2022-12-31,10400,0,14400,1120,24800
2023,2023-12-31,14500,0,15800,1180,30300
2024,2024-12-31,20900,0,18400,1240,39300
2025,2025-12-31,25200,0,17002.32,1350,42202.32
`;

/** Preferred sheet tab names for multi-sheet Westara import JSON. */
const SHEET_KEYS = [
  "year-end aum",
  "year end aum",
  "yearend aum",
  "development",
  "aum history",
  "year end",
] as const;

const COL = {
  year: ["Year", "year", "Fiscal Year"],
  date: ["As Of Date", "As-of Date", "Date", "as_of_date", "Snapshot Date"],
  stocks: ["Stocks", "Stocks EUR", "stocks_eur", "Equities", "Stocks (EUR)"],
  btc: ["BTC", "BTC EUR", "btc_eur", "BTC (EUR)"],
  cash: [
    "Cash",
    "Cash EUR",
    "cash_eur",
    "Cash (EUR)",
    "Cash USD",
    "Cash (USD)",
    "EUR",
    "USD",
    "CHF",
    "GBP",
  ],
  tax: ["Tax Refund", "Tax", "tax_refund_eur", "Tax Refund EUR"],
  total: ["Total AUM", "Total", "total_aum", "TotalAUM", "AUM", "Total (EUR)"],
} as const;

function normalizeKey(key: string) {
  return key.trim().toLowerCase().replace(/\s+/g, " ");
}

function pick(row: Record<string, unknown>, keys: readonly string[]): unknown {
  for (const key of keys) {
    if (row[key] != null && row[key] !== "") return row[key];
  }
  const rowKeys = Object.keys(row);
  for (const key of keys) {
    const nk = normalizeKey(key);
    const match = rowKeys.find((rk) => normalizeKey(rk) === nk);
    if (match && row[match] != null && row[match] !== "") return row[match];
  }
  return undefined;
}

function isEmptyRow(row: Record<string, unknown>): boolean {
  return Object.values(row).every(
    (value) => value == null || String(value).trim() === "",
  );
}

function parseOptionalAmount(value: unknown): number | null {
  const n = parseNumber(value);
  return n != null && n >= 0 ? n : null;
}

function parseYear(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 1990) {
    return value;
  }
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  const fromDate = text.match(/^(\d{4})/);
  if (fromDate) {
    const year = Number(fromDate[1]);
    return Number.isInteger(year) ? year : undefined;
  }
  const n = parseNumber(value);
  if (n != null && Number.isInteger(n) && n >= 1990 && n <= 2100) return n;
  return undefined;
}

function parseAsOfDate(value: unknown, year: number): string {
  const text = String(value ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const eu = text.match(/^(\d{1,2})[./](\d{1,2})[./](\d{4})/);
  if (eu) {
    return `${eu[3]}-${eu[2].padStart(2, "0")}-${eu[1].padStart(2, "0")}`;
  }
  return `${year}-12-31`;
}

function parseSheetRows(
  rows: Record<string, unknown>[],
  sheetName: string,
): YearEndAumImportPreview {
  const errors: string[] = [];
  const parsed: YearEndAumImportRow[] = [];

  rows.forEach((row, idx) => {
    if (isEmptyRow(row)) return;
    const rowNum = idx + 2;
    const year = parseYear(pick(row, COL.year));
    const totalAum = parseNumber(pick(row, COL.total));

    if (!year || totalAum == null) {
      errors.push(
        `${sheetName} row ${rowNum}: missing Year or Total AUM — skipped`,
      );
      return;
    }

    parsed.push({
      year,
      asOfDate: parseAsOfDate(pick(row, COL.date), year),
      stocksEur: parseOptionalAmount(pick(row, COL.stocks)),
      btcEur: parseOptionalAmount(pick(row, COL.btc)),
      cashEur: parseOptionalAmount(pick(row, COL.cash)),
      taxRefundEur: parseOptionalAmount(pick(row, COL.tax)),
      totalAum,
      sourceRow: rowNum,
    });
  });

  return { rows: parsed, sheetName, errors };
}

function parseCsvLine(line: string): string[] {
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
    if (ch === "," && !inQuotes) {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

export function parseYearEndAumCsv(text: string): YearEndAumImportPreview {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return {
      rows: [],
      sheetName: "CSV",
      errors: ["CSV must include a header row and at least one data row."],
    };
  }

  const headers = parseCsvLine(lines[0]);
  const rows = lines.slice(1).map((line) => {
    const cells = parseCsvLine(line);
    const row: Record<string, unknown> = {};
    headers.forEach((header, index) => {
      row[header] = cells[index] ?? null;
    });
    return row;
  });

  return parseSheetRows(rows, "CSV");
}

function findYearEndSheetName(
  sheets: Record<string, WestaraImportSheetRows>,
): string | null {
  const names = Object.keys(sheets);
  const byName = names.find((name) =>
    SHEET_KEYS.some((key) => normalizeKey(name) === key),
  );
  if (byName) return byName;

  for (const name of names) {
    const rows = sheets[name] ?? [];
    if (!rows.length) continue;
    const first = rows.find((row) => !isEmptyRow(row));
    if (!first) continue;
    const hasYear = pick(first, COL.year) != null;
    const hasTotal = pick(first, COL.total) != null;
    if (hasYear && hasTotal) return name;
  }

  return null;
}

/**
 * Extract year-end AUM rows from a multi-sheet Westara import JSON document.
 * Prefer a tab named “Year-end AUM” (or alias); otherwise first sheet with Year + Total AUM.
 */
export function parseYearEndAumDocument(
  buffer: ArrayBuffer,
): YearEndAumImportPreview {
  const doc = decodeWestaraImportDocument(buffer);
  if (!doc) {
    return {
      rows: [],
      sheetName: null,
      errors: [
        "Not a Westara import JSON document. Use broker CSV, Westara import JSON, or a year-end CSV.",
      ],
    };
  }

  const sheetName = findYearEndSheetName(doc.sheets);
  if (!sheetName) {
    return {
      rows: [],
      sheetName: null,
      errors: [
        "No sheet with Year + Total AUM columns found. Try a tab named “Year-end AUM” or “Development”.",
      ],
    };
  }

  return parseSheetRows(doc.sheets[sheetName] ?? [], sheetName);
}

export function parseYearEndAumFile(
  buffer: ArrayBuffer,
  filename: string,
): YearEndAumImportPreview {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".csv")) {
    const text = decodeImportedFileBuffer(buffer);
    return parseYearEndAumCsv(text);
  }
  if (lower.endsWith(".json")) {
    return parseYearEndAumDocument(buffer);
  }
  // Extension-less buffers (e.g. internal previews) — try Westara JSON first.
  const asJson = parseYearEndAumDocument(buffer);
  if (asJson.rows.length > 0 || asJson.sheetName) return asJson;
  return {
    rows: [],
    sheetName: null,
    errors: [
      "Upload a CSV with Year and Total AUM columns, or a Westara import JSON with a Year-end AUM sheet.",
    ],
  };
}

export function summarizeYearEndImportPreview(
  rows: YearEndAumImportRow[],
  existingYears: ReadonlySet<number>,
): YearEndAumImportPreviewSummary {
  let newCount = 0;
  let updateCount = 0;
  for (const row of rows) {
    if (existingYears.has(row.year)) updateCount++;
    else newCount++;
  }
  return { total: rows.length, newCount, updateCount };
}

export function formatYearEndImportPreviewSummary(
  summary: YearEndAumImportPreviewSummary,
  sheetName?: string | null,
): string {
  const parts = [
    `${summary.total} year-end snapshot${summary.total === 1 ? "" : "s"} found`,
    `${summary.newCount} new`,
    `${summary.updateCount} update${summary.updateCount === 1 ? "" : "s"}`,
  ];
  const base = parts.join(" — ");
  return sheetName ? `${base} · ${sheetName}` : base;
}

export type YearEndImportStatusKey = "new" | "update" | "skip";

export function resolveImportRowStatus(
  year: number,
  existingYears: ReadonlySet<number>,
  conflictPolicy: YearEndAumImportConflictPolicy,
  rowOverride?: YearEndAumRowOverride,
): { action: YearEndAumRowOverride; statusKey: YearEndImportStatusKey } {
  if (rowOverride) {
    const exists = existingYears.has(year);
    return {
      action: rowOverride,
      statusKey: rowOverride === "skip" ? "skip" : exists ? "update" : "new",
    };
  }
  const exists = existingYears.has(year);
  if (!exists) return { action: "upsert", statusKey: "new" };
  if (conflictPolicy === "skip") {
    return { action: "skip", statusKey: "skip" };
  }
  return { action: "upsert", statusKey: "update" };
}

export function buildImportCommitRows(
  rows: YearEndAumImportRow[],
  existingYears: ReadonlySet<number>,
  conflictPolicy: YearEndAumImportConflictPolicy,
  rowOverrides?: Readonly<YearEndAumRowOverrides>,
): YearEndAumImportCommitRow[] {
  return rows.map((row) => {
    const override = rowOverrides?.[row.year];
    if (override) {
      return { ...row, action: override };
    }
    return {
      ...row,
      action:
        existingYears.has(row.year) && conflictPolicy === "skip"
          ? "skip"
          : "upsert",
    };
  });
}

export function mergeExistingYearsAfterCommit(
  existingYears: ReadonlySet<number>,
  rows: YearEndAumImportRow[],
  conflictPolicy: YearEndAumImportConflictPolicy,
  rowOverrides?: Readonly<YearEndAumRowOverrides>,
): Set<number> {
  const commitRows = buildImportCommitRows(
    rows,
    existingYears,
    conflictPolicy,
    rowOverrides,
  );
  const next = new Set(existingYears);
  for (const row of commitRows) {
    if (row.action === "upsert") next.add(row.year);
  }
  return next;
}

export function summarizeImportResult(
  commitRows: YearEndAumImportCommitRow[],
  existingYears: ReadonlySet<number>,
): YearEndAumImportResult {
  let imported = 0;
  let updated = 0;
  let skipped = 0;

  for (const row of commitRows) {
    if (row.action === "skip") {
      skipped++;
      continue;
    }
    if (existingYears.has(row.year)) updated++;
    else imported++;
  }

  return {
    imported,
    updated,
    skipped,
    total: commitRows.length,
  };
}
