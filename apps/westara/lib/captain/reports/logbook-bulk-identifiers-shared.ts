import {
  LOGBOOK_NAME_MAX_LENGTH,
  normalizeLogbookName,
  normalizeLogbookSymbol,
} from "@/lib/captain/reports/logbook-form-shared";
import type {
  LogbookListFilters,
  LogbookRow,
} from "@/lib/captain/reports/logbook-shared";

export const LOGBOOK_BULK_MIXED_VALUE_PREFIX = "mixed:";

export const LOGBOOK_BULK_PATCH_MAX_ROWS = 5_000;
export const LOGBOOK_BULK_PATCH_CONFIRM_THRESHOLD = 500;

export const LOGBOOK_BULK_IDENTIFIER_FIELDS = [
  "symbol",
  "name",
  "exchange",
  "accountId",
] as const;

export type LogbookBulkIdentifierField =
  (typeof LOGBOOK_BULK_IDENTIFIER_FIELDS)[number];

export type LogbookBulkIdentifierFormValues = {
  applySymbol: boolean;
  applyName: boolean;
  applyExchange: boolean;
  applyAccount: boolean;
  symbol: string;
  name: string;
  exchange: string;
  accountId: string;
};

export type LogbookBulkIdentifierPatch = {
  symbol?: string;
  name?: string | null;
  exchange?: string | null;
  accountId?: string;
};

export type BulkIdentifierPatchErrorCode =
  | "invalidTicker"
  | "selectAccount"
  | "enableField";

export function defaultBulkIdentifierFormValues(): LogbookBulkIdentifierFormValues {
  return {
    applySymbol: false,
    applyName: false,
    applyExchange: false,
    applyAccount: false,
    symbol: "",
    name: "",
    exchange: "",
    accountId: "",
  };
}

export function summarizeFieldValues(
  rows: LogbookRow[],
  field: LogbookBulkIdentifierField,
): string {
  if (rows.length === 0) return "—";

  const values = new Set<string>();
  for (const row of rows) {
    if (field === "symbol") values.add(row.symbol);
    else if (field === "name") values.add(row.name?.trim() || "—");
    else if (field === "accountId") values.add(row.accountName?.trim() || "—");
    else values.add(row.exchange?.trim() || "—");
  }

  if (values.size === 1) return [...values][0] ?? "—";
  return `${LOGBOOK_BULK_MIXED_VALUE_PREFIX}${values.size}`;
}

export function isBulkMixedSummarizedValue(value: string): boolean {
  return value.startsWith(LOGBOOK_BULK_MIXED_VALUE_PREFIX);
}

export function bulkMixedSummarizedCount(value: string): number | null {
  if (!isBulkMixedSummarizedValue(value)) return null;
  const count = Number(value.slice(LOGBOOK_BULK_MIXED_VALUE_PREFIX.length));
  return Number.isFinite(count) && count > 0 ? count : null;
}

export function buildBulkIdentifierPatch(
  values: LogbookBulkIdentifierFormValues,
):
  | {
      ok: true;
      fields: LogbookBulkIdentifierField[];
      patch: LogbookBulkIdentifierPatch;
    }
  | { ok: false; code: BulkIdentifierPatchErrorCode } {
  const fields: LogbookBulkIdentifierField[] = [];
  const patch: LogbookBulkIdentifierPatch = {};

  if (values.applySymbol) {
    const symbol = normalizeLogbookSymbol(values.symbol);
    if (!symbol) {
      return { ok: false, code: "invalidTicker" };
    }
    fields.push("symbol");
    patch.symbol = symbol;
  }

  if (values.applyName) {
    fields.push("name");
    patch.name = normalizeLogbookName(values.name);
  }

  if (values.applyExchange) {
    fields.push("exchange");
    const trimmed = values.exchange.trim();
    patch.exchange = trimmed.length > 0 ? trimmed.slice(0, 64) : null;
  }

  if (values.applyAccount) {
    const accountId = values.accountId.trim();
    if (!accountId) {
      return { ok: false, code: "selectAccount" };
    }
    fields.push("accountId");
    patch.accountId = accountId;
  }

  if (fields.length === 0) {
    return { ok: false, code: "enableField" };
  }

  return { ok: true, fields, patch };
}

export function bulkIdentifierChangesAccount(
  fields: LogbookBulkIdentifierField[],
  patch: LogbookBulkIdentifierPatch,
  sampleRows: LogbookRow[],
): boolean {
  if (!fields.includes("accountId") || !patch.accountId) return false;
  return sampleRows.some((row) => row.accountId !== patch.accountId);
}

export function bulkIdentifierChangesTicker(
  fields: LogbookBulkIdentifierField[],
  patch: LogbookBulkIdentifierPatch,
  sampleRows: LogbookRow[],
): boolean {
  if (!fields.includes("symbol") || !patch.symbol) return false;
  const next = patch.symbol.toUpperCase();
  return sampleRows.some((row) => row.symbol.toUpperCase() !== next);
}

export function formatBulkIdentifierPreviewValue(value: string): string {
  return value.trim().length > 0 ? value : "—";
}

export type LogbookBulkPatchFilters = LogbookListFilters;

export function buildBulkPatchFilterSummary(filters: {
  accountName?: string;
  year?: string;
  query?: string;
  typeLabel?: string;
}): string[] {
  const parts: string[] = [];
  if (filters.accountName) parts.push(filters.accountName);
  if (filters.year && filters.year !== "all") parts.push(filters.year);
  if (filters.query) parts.push(`“${filters.query}”`);
  if (filters.typeLabel) {
    parts.push(filters.typeLabel);
  }
  return parts;
}

export const LOGBOOK_EXCHANGE_MAX_LENGTH = 64;

export function bulkIdentifierNameMaxLength() {
  return LOGBOOK_NAME_MAX_LENGTH;
}
