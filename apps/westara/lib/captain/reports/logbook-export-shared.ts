/**
 * Logbook multi-format export — CSV / JSON contracts.
 * Headers and JSON fields stay reimport-stable for backup and restore.
 */

import { LOGBOOK_EXPORT_MAX_ROWS } from "@/lib/captain/reports/logbook-list-params-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

/** Bump when breaking export document shape. */
export const LOGBOOK_EXPORT_SCHEMA = "westara.logbook.export" as const;
export const LOGBOOK_EXPORT_VERSION = 1 as const;

/**
 * Canonical tabular headers — import auto-maps these (EN workbook style).
 * "Amount Base" = portfolio base cash at trade date (legacy: Amount EUR).
 */
export const LOGBOOK_CSV_HEADERS = [
  "Id",
  "Date",
  "Account",
  "Symbol",
  "Name",
  "Type",
  "Qty",
  "Price",
  "Amount",
  "Amount Base",
  "FX Rate",
  "Fee",
  "Tax",
  "Currency",
  "Exchange",
  "External Ref",
  "Notes",
] as const;

export type LogbookExportScope = "matching" | "all";
export type LogbookExportFormat = "csv" | "json";

export const LOGBOOK_EXPORT_FORMATS: readonly LogbookExportFormat[] = [
  "csv",
  "json",
] as const;

/** Human + import-friendly type labels (Title Case). */
const LOGBOOK_EXPORT_TYPE_LABELS: Record<string, string> = {
  buy: "Buy",
  sell: "Sell",
  dividend: "Dividend",
  transfer_in: "Transfer In",
  transfer_out: "Transfer Out",
  stock_split: "Stock Split",
  fee: "Fee",
  opening_balance: "Opening Balance",
};

const LOGBOOK_EXPORT_TYPE_FROM_LABEL: Record<string, string> = {
  buy: "buy",
  sell: "sell",
  dividend: "dividend",
  "transfer in": "transfer_in",
  transfer_in: "transfer_in",
  "transfer out": "transfer_out",
  transfer_out: "transfer_out",
  "stock split": "stock_split",
  stock_split: "stock_split",
  fee: "fee",
  "opening balance": "opening_balance",
  opening_balance: "opening_balance",
};

export function formatLogbookExportType(transactionType: string): string {
  const key = transactionType.trim().toLowerCase();
  return LOGBOOK_EXPORT_TYPE_LABELS[key] ?? transactionType;
}

export function parseLogbookExportType(raw: string | null | undefined): string {
  const key = (raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ");
  return (
    LOGBOOK_EXPORT_TYPE_FROM_LABEL[key] ??
    LOGBOOK_EXPORT_TYPE_FROM_LABEL[key.replace(/\s/g, "_")] ??
    (raw ?? "").trim().toLowerCase().replace(/\s+/g, "_")
  );
}

/** Fixed decimals for money; strip trailing zeros for qty/price/fx. */
export function formatLogbookExportNumber(
  value: number | null | undefined,
  maxFractionDigits: number,
  options?: { fixed?: boolean },
): string {
  if (value == null || !Number.isFinite(value)) return "";
  if (options?.fixed) {
    return value.toFixed(maxFractionDigits);
  }
  const fixed = value.toFixed(maxFractionDigits);
  if (!fixed.includes(".")) return fixed;
  return fixed.replace(/\.?0+$/, "") || "0";
}

export function buildLogbookExportFilename(
  scope: LogbookExportScope,
  format: LogbookExportFormat = "csv",
  date = new Date(),
): string {
  const day = date.toISOString().slice(0, 10);
  const base =
    scope === "all"
      ? `westara-logbook-backup-${day}`
      : `westara-logbook-${day}`;
  return `${base}.${format}`;
}

export type LogbookCsvExportRow = {
  id: string;
  transactionDate: string;
  transactionType: string;
  symbol: string;
  name: string | null;
  accountName: string;
  quantity: number;
  price: number | null;
  amount: number;
  amountEur: number;
  fxRate: number;
  fee: number | null;
  tax: number | null;
  currency: string;
  exchange: string | null;
  externalRef?: string | null;
  notes: string | null;
};

export type LogbookExportAccountSummary = {
  name: string;
};

export type LogbookExportDocument = {
  schema: typeof LOGBOOK_EXPORT_SCHEMA | string;
  version: number;
  exportedAt: string;
  scope: LogbookExportScope;
  /** Portfolio base used when amountEur / Amount Base was computed. */
  baseCurrency: string;
  formatNote: string;
  accounts: LogbookExportAccountSummary[];
  transactions: LogbookCsvExportRow[];
};

export function toLogbookCsvExportRow(
  row: Pick<
    LogbookRow,
    | "id"
    | "transactionDate"
    | "transactionType"
    | "symbol"
    | "name"
    | "accountName"
    | "quantity"
    | "price"
    | "amount"
    | "amountEur"
    | "fxRate"
    | "fee"
    | "tax"
    | "currency"
    | "exchange"
    | "externalRef"
    | "notes"
  >,
): LogbookCsvExportRow {
  const amountEur = row.amountEur;
  const amount =
    row.amount != null && Number.isFinite(row.amount) ? row.amount : amountEur;
  const fxRate =
    row.fxRate != null && Number.isFinite(row.fxRate) && row.fxRate > 0
      ? row.fxRate
      : 1;
  return {
    id: row.id,
    transactionDate: row.transactionDate,
    transactionType: row.transactionType,
    symbol: row.symbol,
    name: row.name,
    accountName: row.accountName,
    quantity: row.quantity,
    price: row.price,
    amount,
    amountEur,
    fxRate,
    fee: row.fee,
    tax: row.tax,
    currency: row.currency,
    exchange: row.exchange,
    externalRef: row.externalRef,
    notes: row.notes,
  };
}

export function collectLogbookExportAccounts(
  rows: LogbookCsvExportRow[],
): LogbookExportAccountSummary[] {
  const names = new Set<string>();
  for (const row of rows) {
    const name = row.accountName?.trim();
    if (name) names.add(name);
  }
  return [...names]
    .sort((a, b) => a.localeCompare(b))
    .map((name) => ({ name }));
}

export function buildLogbookExportDocument(input: {
  rows: Parameters<typeof toLogbookCsvExportRow>[0][];
  scope: LogbookExportScope;
  baseCurrency?: string;
  exportedAt?: string;
}): LogbookExportDocument {
  const transactions = input.rows.map(toLogbookCsvExportRow);
  return {
    schema: LOGBOOK_EXPORT_SCHEMA,
    version: LOGBOOK_EXPORT_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    scope: input.scope,
    baseCurrency: (input.baseCurrency ?? "EUR").trim().toUpperCase() || "EUR",
    formatNote:
      "CSV = portable logbook (spreadsheet/reimport). JSON = same ledger for scripts/restore. Full account export is Profile → Export data (JSON).",
    accounts: collectLogbookExportAccounts(transactions),
    transactions,
  };
}

/** Max pages when paginating a full backup (page size = LOGBOOK_EXPORT_MAX_ROWS). */
export const LOGBOOK_EXPORT_MAX_PAGES = 20;

export function logbookExportPageSize(): number {
  return LOGBOOK_EXPORT_MAX_ROWS;
}

export function shouldContinueLogbookExport(input: {
  pagesFetched: number;
  rowsCollected: number;
  totalCount: number;
  lastPageSize: number;
  pageSize: number;
}): boolean {
  if (input.lastPageSize <= 0) return false;
  if (input.rowsCollected >= input.totalCount) return false;
  if (input.pagesFetched >= LOGBOOK_EXPORT_MAX_PAGES) return false;
  if (input.lastPageSize < input.pageSize) return false;
  return true;
}
