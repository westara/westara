import type { KeyboardEvent } from "react";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { formatQtyCompact, formatQtySum } from "@/lib/captain/core/formatters";
import {
  encodeCommaSeparated,
  parseCommaSeparatedValues,
} from "@/lib/captain/core/multi-filter-shared";
import { transactionTypeBadgeClass } from "@/lib/captain/core/transaction-type-badge-shared";
import { foldLogbookReplayNetQuantitiesBySymbol } from "@/lib/captain/fleet/fleet-reconcile-shared";
import { formatStockSplitQuantityDisplay } from "@/lib/captain/ledger/stock-split-shared";
import { isLogbookCashSymbol } from "@/lib/captain/pricing/instrument-identity-shared";
import {
  type LogbookListFilters,
  type LogbookListPatch,
  type LogbookQuantityByCurrency,
  type LogbookQuantityUnit,
  type LogbookRow,
  type LogbookSortColumn,
  type LogbookSortDir,
  logbookCountsTowardPositionQuantity,
  logbookRowMatchesFilters,
  normalizeLogbookQuantityCurrency,
  normalizeLogbookSearchQuery,
  parseLogbookYearFilter,
} from "@/lib/captain/reports/logbook-shared";

export const LOGBOOK_TYPE_FILTER_OPTIONS = [
  { value: "all", label: "All types" },
  { value: "buy", label: "Buy" },
  { value: "sell", label: "Sell" },
  { value: "dividend", label: "Dividend" },
  { value: "stock_split", label: "Stock split" },
  { value: "transfer_in", label: "Transfer in" },
  { value: "transfer_out", label: "Transfer out" },
  { value: "fee", label: "Fee" },
] as const;

export const LOGBOOK_SCOPED_TYPE_FILTER_OPTIONS =
  LOGBOOK_TYPE_FILTER_OPTIONS.filter((option) => option.value !== "all");

const LOGBOOK_FILTER_TRANSACTION_TYPES = new Set<string>(
  LOGBOOK_SCOPED_TYPE_FILTER_OPTIONS.map((option) => option.value),
);

export function parseLogbookTypesFromSearchParams(params: {
  types?: string | null;
  transactionType?: string | null;
}): string[] {
  const fromList = parseCommaSeparatedValues(params.types).filter((type) =>
    LOGBOOK_FILTER_TRANSACTION_TYPES.has(type),
  );
  if (fromList.length > 0) return fromList;

  const fromSingle = params.transactionType?.trim();
  if (
    fromSingle &&
    fromSingle !== "all" &&
    LOGBOOK_FILTER_TRANSACTION_TYPES.has(fromSingle)
  ) {
    return [fromSingle];
  }
  return [];
}

export function logbookTypeFilterLabels(types: readonly string[]): string[] {
  return types.map(
    (type) =>
      LOGBOOK_TYPE_FILTER_OPTIONS.find((option) => option.value === type)
        ?.label ?? type.replace(/_/g, " "),
  );
}

export function logbookEurClass(value: number) {
  if (value < 0) return "text-[var(--captain-crimson)]";
  if (value > 0) return "text-[var(--captain-gold)]";
  return "text-muted-foreground";
}

/**
 * Name-column provenance for openings only.
 * Broker buys/sells keep provenance in the edit sheet, not the dense table.
 */
export type LogbookOpeningProvenance = "import" | "manual";

export function resolveLogbookOpeningProvenance(input: {
  transactionType: string;
  hasImportHash?: boolean;
}): LogbookOpeningProvenance | null {
  if (input.transactionType !== "opening_balance") return null;
  return input.hasImportHash === true ? "import" : "manual";
}

export function logbookTypeBadgeClass(type: string) {
  return transactionTypeBadgeClass(type);
}

export function formatLogbookRowQuantity(
  row: {
    transactionType: string;
    quantity: number;
    notes?: string | null;
    symbol?: string;
    currency?: string;
  },
  formatLocale?: string,
): string {
  if (row.transactionType === "stock_split") {
    return formatStockSplitQuantityDisplay({
      notes: row.notes,
      quantity: row.quantity,
      formatLocale,
    });
  }
  const qty = formatQtySum(row.quantity, formatLocale);
  // Cash ledger qty is native currency units — show the code next to the number.
  if (row.symbol && isLogbookCashSymbol(row.symbol)) {
    const code =
      normalizeLogbookQuantityCurrency(row.currency) ??
      normalizeLogbookQuantityCurrency(row.symbol);
    if (code) return `${qty} ${code}`;
  }
  return qty;
}

/** Desktop table columns (Börse lives on the edit sheet, not the grid). */
export const LOGBOOK_TABLE_COLUMN_COUNT = 11;

/** Footer / group totals — compact BTC; keep 8-decimal precision on row qty. */
function formatLogbookTotalQuantity(
  quantity: number,
  unit: LogbookQuantityUnit,
  formatLocale?: string,
): string {
  if (unit === "bitcoin") {
    return formatQtyCompact(quantity, formatLocale);
  }
  return formatQtySum(quantity, formatLocale);
}

export type FormatLogbookQuantityTotalsOptions = {
  quantityCurrencies?: string[];
  quantityUnit?: LogbookQuantityUnit;
  quantityByCurrency?: LogbookQuantityByCurrency[];
  formatLocale?: string;
};

function formatCashQuantityParts(
  quantityByCurrency: LogbookQuantityByCurrency[],
  totalQuantity: number,
  quantityCurrencies: string[] | undefined,
  formatLocale?: string,
): string {
  if (quantityByCurrency.length > 0) {
    return quantityByCurrency
      .map(
        (entry) =>
          `${formatQtySum(entry.quantity, formatLocale)} ${entry.currency}`,
      )
      .join(" · ");
  }
  // Multi-fiat without a breakdown is not displayable as one number.
  if ((quantityCurrencies?.length ?? 0) > 1) return "—";
  const code = quantityCurrencies?.[0];
  if (code) return `${formatQtySum(totalQuantity, formatLocale)} ${code}`;
  return formatQtySum(totalQuantity, formatLocale);
}

export function formatLogbookTypeTotalsQuantity(
  transactionType: string,
  totalQuantity: number,
  quantityCurrencies?: string[],
  formatLocale?: string,
  quantityUnit?: LogbookQuantityUnit,
  quantityByCurrency?: LogbookQuantityByCurrency[],
) {
  if (!logbookCountsTowardPositionQuantity(transactionType)) return "—";
  const unit = quantityUnit ?? "shares";
  if (unit === "mixed") return "—";
  if (unit === "cash") {
    return formatCashQuantityParts(
      quantityByCurrency ?? [],
      totalQuantity,
      quantityCurrencies,
      formatLocale,
    );
  }
  // shares | bitcoin | none — BTC totals compact; row cells keep 8 decimals
  return formatLogbookTotalQuantity(totalQuantity, unit, formatLocale);
}

/** Symbol-group net qty — cash tickers get a currency suffix. */
export function formatLogbookSymbolTotalsQuantity(
  symbol: string,
  totalQuantity: number,
  formatLocale?: string,
) {
  if (isLogbookCashSymbol(symbol)) {
    const code = symbol.trim().toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && code !== "CASH") {
      return `${formatQtySum(totalQuantity, formatLocale)} ${code}`;
    }
  }
  if (isBtcSymbol(symbol)) {
    return formatQtyCompact(totalQuantity, formatLocale);
  }
  return formatQtySum(totalQuantity, formatLocale);
}

/**
 * Grand-total qty:
 * - shares → combined share count (quote currency ignored)
 * - cash single → "1.234 EUR"
 * - cash multi → "1.234 EUR · 500 USD"
 * - mixed cash+shares → "—"
 */
export function formatLogbookFilterTotalsQuantity(
  totalQuantity: number,
  quantityCurrenciesOrOptions?: string[] | FormatLogbookQuantityTotalsOptions,
  formatLocaleArg?: string,
) {
  const options: FormatLogbookQuantityTotalsOptions = Array.isArray(
    quantityCurrenciesOrOptions,
  )
    ? {
        quantityCurrencies: quantityCurrenciesOrOptions,
        formatLocale: formatLocaleArg,
      }
    : (quantityCurrenciesOrOptions ?? {});

  const {
    quantityCurrencies,
    quantityUnit = "shares",
    quantityByCurrency = [],
    formatLocale,
  } = options;

  if (quantityUnit === "mixed") return "—";
  if (quantityUnit === "cash") {
    return formatCashQuantityParts(
      quantityByCurrency,
      totalQuantity,
      quantityCurrencies,
      formatLocale,
    );
  }
  // shares | bitcoin | none — plain qty (equities may span quote currencies)
  return formatLogbookTotalQuantity(totalQuantity, quantityUnit, formatLocale);
}

export function logbookRowKeyboard(e: KeyboardEvent, open: () => void) {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    open();
  }
}

const LOGBOOK_TRANSACTION_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const LOGBOOK_TRANSACTION_DATA_ATTR = "data-logbook-transaction";

export function parseLogbookTransactionId(
  value: string | null | undefined,
): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed || !LOGBOOK_TRANSACTION_UUID_RE.test(trimmed)) return undefined;
  return trimmed;
}

/** Survives App Router soft navigations that remount the logbook client tree. */
export const LOGBOOK_EDIT_INTENT_KEY = "captain:logbook-edit-pending";

export function stashLogbookEditIntent(row: LogbookRow): void {
  if (typeof window === "undefined") return;
  sessionStorage.setItem(LOGBOOK_EDIT_INTENT_KEY, JSON.stringify(row));
}

export function consumeLogbookEditIntent(): LogbookRow | null {
  if (typeof window === "undefined") return null;
  const raw = sessionStorage.getItem(LOGBOOK_EDIT_INTENT_KEY);
  sessionStorage.removeItem(LOGBOOK_EDIT_INTENT_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as LogbookRow;
  } catch {
    return null;
  }
}

/** Keep list filters when stripping ?transaction= from the URL. */
export function syncLogbookTransactionDeepLinkParams(
  params: URLSearchParams,
  row: Pick<LogbookRow, "symbol" | "transactionDate" | "accountId">,
): void {
  params.delete("transaction");

  const symbol = row.symbol?.trim();
  if (symbol && !params.get("query")) {
    params.set("query", symbol);
  }

  const year = parseLogbookYearFilter(row.transactionDate?.slice(0, 4));
  if (year != null && !params.get("years") && !params.get("year")) {
    params.set("years", String(year));
  }
}

/** Deep link to a logbook transaction — opens the edit sheet on arrival. */
export function buildLogbookTransactionHref(input: {
  transactionId: string;
  accountId?: string;
  symbol?: string;
  transactionDate?: string;
}): string {
  const params = new URLSearchParams({
    transaction: input.transactionId,
  });
  if (input.accountId) {
    params.set("accounts", input.accountId);
  }
  const symbol = input.symbol?.trim();
  if (symbol) {
    params.set("query", symbol);
  }
  const year = parseLogbookYearFilter(input.transactionDate?.slice(0, 4));
  if (year != null) {
    params.set("years", String(year));
  }
  return `/log?${params.toString()}`;
}

/**
 * Deep link to the logbook list with optional filters (no page/sort noise).
 * Used by reports (Realized year, Closed holding) to drill into activity.
 */
export function buildLogbookFilterHref(
  input: {
    query?: string | null;
    accountFilters?: readonly string[];
    yearFilters?: readonly number[];
    typeFilters?: readonly string[];
  } = {},
): string {
  const params = new URLSearchParams();
  const q = normalizeLogbookSearchQuery(input.query ?? "");
  if (q) params.set("query", q);

  const accounts = encodeCommaSeparated(input.accountFilters ?? []);
  if (accounts) params.set("accounts", accounts);

  const years = encodeCommaSeparated(
    (input.yearFilters ?? [])
      .map((year) => parseLogbookYearFilter(year))
      .filter((year): year is number => year != null),
  );
  if (years) params.set("years", years);

  const types = encodeCommaSeparated(
    (input.typeFilters ?? []).filter((type) =>
      LOGBOOK_FILTER_TRANSACTION_TYPES.has(type),
    ),
  );
  if (types) params.set("types", types);

  const qs = params.toString();
  return qs ? `/log?${qs}` : "/log";
}

/** Realized report year rollup — sell + transfer_out by sell calendar year. */
export const LOGBOOK_REALIZED_EXIT_TYPE_FILTERS = [
  "sell",
  "transfer_out",
] as const;

function escapeAttrValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export function logbookTransactionRowSelector(transactionId: string): string {
  return `[${LOGBOOK_TRANSACTION_DATA_ATTR}="${escapeAttrValue(transactionId)}"]`;
}

export function scrollLogbookTransactionIntoView(transactionId: string) {
  if (typeof document === "undefined") return;

  requestAnimationFrame(() => {
    const node = document.querySelector<HTMLElement>(
      logbookTransactionRowSelector(transactionId),
    );
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      node.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
}

function applyPatchToKnownRows(
  rows: LogbookRow[],
  patch: LogbookListPatch,
): LogbookRow[] {
  if (patch.op === "remove") {
    return rows.filter((row) => row.id !== patch.rowId);
  }
  const without = rows.filter((row) => row.id !== patch.row.id);
  return [...without, patch.row];
}

function symbolsTouchedByPatch(
  patch: LogbookListPatch,
  rows: LogbookRow[],
): Set<string> {
  const symbols = new Set<string>();
  if (patch.op === "upsert") {
    symbols.add(patch.row.symbol);
    const previous = rows.find((row) => row.id === patch.row.id);
    if (previous) symbols.add(previous.symbol);
    return symbols;
  }
  const removed = patch.row ?? rows.find((row) => row.id === patch.rowId);
  if (removed) symbols.add(removed.symbol);
  return symbols;
}

function patchTouchesStockSplit(
  patch: LogbookListPatch,
  rows: LogbookRow[],
  symbols: Set<string>,
): boolean {
  if (patch.op === "upsert" && patch.row.transactionType === "stock_split") {
    return true;
  }
  if (patch.row?.transactionType === "stock_split") return true;
  return rows.some(
    (row) => row.transactionType === "stock_split" && symbols.has(row.symbol),
  );
}

/**
 * Best-effort replay net for the patched ticker after split edits.
 * Page-local knownRows can miss other names — do not override sibling nets.
 * Server list totals replace this on refresh.
 */
export function buildOptimisticReplayNetBySymbol(
  knownRows: LogbookRow[],
  patch: LogbookListPatch,
  filters: LogbookListFilters,
): Record<string, number> | undefined {
  const filtered = knownRows.filter((row) =>
    logbookRowMatchesFilters(row, filters),
  );
  const touched = symbolsTouchedByPatch(patch, filtered);
  if (touched.size === 0) return undefined;
  if (!patchTouchesStockSplit(patch, filtered, touched)) return undefined;

  const source = applyPatchToKnownRows(filtered, patch).filter((row) =>
    touched.has(row.symbol),
  );
  const replayNet = foldLogbookReplayNetQuantitiesBySymbol(
    source.map((row) => ({
      accountId: row.accountId,
      symbol: row.symbol,
      transactionType: row.transactionType,
      quantity: row.quantity,
      transactionDate: row.transactionDate,
      notes: row.notes,
      price: row.price,
      amountEur: row.amountEur,
      fee: row.fee,
    })),
  );

  if (replayNet.size === 0) return undefined;
  return Object.fromEntries(replayNet);
}

export function buildLogbookListSearchParams(input: {
  page: number;
  pageSize: number;
  query: string;
  accountFilters: string[];
  yearFilters: number[];
  typeFilters: string[];
  sortBy: LogbookSortColumn;
  sortDir: LogbookSortDir;
  /** When false, skip realized P&L enrichment (CSV export). */
  enrichRealized?: boolean;
}) {
  const params = new URLSearchParams({
    page: String(input.page),
    pageSize: String(input.pageSize),
    sortBy: input.sortBy,
    sortDir: input.sortDir,
  });
  const q = normalizeLogbookSearchQuery(input.query);
  if (q) params.set("query", q);
  const accounts = encodeCommaSeparated(input.accountFilters);
  if (accounts) params.set("accounts", accounts);
  const years = encodeCommaSeparated(input.yearFilters);
  if (years) params.set("years", years);
  const types = encodeCommaSeparated(input.typeFilters);
  if (types) params.set("types", types);
  if (input.enrichRealized === false) {
    params.set("enrichRealized", "0");
  }
  return params;
}
