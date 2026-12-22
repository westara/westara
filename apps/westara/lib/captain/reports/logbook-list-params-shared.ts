/**
 * Logbook list paging, sort, year filters, and search patterns.
 */

export const LOGBOOK_PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export const DEFAULT_LOGBOOK_PAGE_SIZE = 50;

export const LOGBOOK_MAX_PAGE_SIZE = 100;

export const LOGBOOK_EXPORT_MAX_ROWS = 10_000;

export const LOGBOOK_MAX_SEARCH_LENGTH = 128;

export const LOGBOOK_SORT_COLUMNS = [
  "transactionDate",
  "transactionType",
  "symbol",
  "name",
  "exchange",
  "accountName",
  "quantity",
  "price",
  "fee",
  "tax",
  "amountEur",
] as const;

export type LogbookSortColumn = (typeof LOGBOOK_SORT_COLUMNS)[number];

export type LogbookSortDir = "asc" | "desc";

export const DEFAULT_LOGBOOK_SORT_BY: LogbookSortColumn = "transactionDate";
export const DEFAULT_LOGBOOK_SORT_DIR: LogbookSortDir = "desc";

/** Columns that default to descending when first selected. */
export const LOGBOOK_SORT_DEFAULT_DESC: readonly LogbookSortColumn[] = [
  "transactionDate",
  "quantity",
  "price",
  "fee",
  "tax",
  "amountEur",
];

export type LogbookYearOption = {
  year: number;
  count: number;
};

export const LOGBOOK_YEAR_MIN = 1970;
export const LOGBOOK_YEAR_MAX = 2100;

export function parseLogbookYearFilter(
  value?: string | number | null,
): number | undefined {
  if (value == null || value === "all") return undefined;
  const year = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(year)) return undefined;
  if (year < LOGBOOK_YEAR_MIN || year > LOGBOOK_YEAR_MAX) return undefined;
  return year;
}

export type LogbookListParams = {
  page?: number;
  pageSize?: number;
  query?: string;
  /** @deprecated Prefer accountIds */
  accountId?: string;
  accountIds?: string[];
  /** @deprecated Prefer transactionTypes */
  transactionType?: string;
  transactionTypes?: string[];
  /** @deprecated Prefer years */
  year?: string | number;
  years?: number[];
  sortBy?: LogbookSortColumn | string;
  sortDir?: LogbookSortDir | string;
  /**
   * When false, skip cost-basis realized P&L enrichment (CSV export).
   * Default true for interactive list UI.
   */
  enrichRealized?: boolean;
};

export function resolveLogbookListAccountIds(
  params: Pick<LogbookListParams, "accountId" | "accountIds">,
): string[] | undefined {
  if (params.accountIds?.length) return params.accountIds;
  if (params.accountId && params.accountId !== "all") return [params.accountId];
  return undefined;
}

export function resolveLogbookListYears(
  params: Pick<LogbookListParams, "year" | "years">,
): number[] | undefined {
  if (params.years?.length) return params.years;
  const year = parseLogbookYearFilter(params.year);
  return year != null ? [year] : undefined;
}

export function resolveLogbookListTransactionTypes(
  params: Pick<LogbookListParams, "transactionType" | "transactionTypes">,
): string[] | undefined {
  if (params.transactionTypes?.length) return params.transactionTypes;
  if (params.transactionType && params.transactionType !== "all") {
    return [params.transactionType];
  }
  return undefined;
}

export function normalizeLogbookSort(
  sortBy?: string,
  sortDir?: string,
): { sortBy: LogbookSortColumn; sortDir: LogbookSortDir } {
  const by = LOGBOOK_SORT_COLUMNS.includes(sortBy as LogbookSortColumn)
    ? (sortBy as LogbookSortColumn)
    : DEFAULT_LOGBOOK_SORT_BY;
  const dir: LogbookSortDir =
    sortDir === "asc" || sortDir === "desc"
      ? sortDir
      : DEFAULT_LOGBOOK_SORT_DIR;
  return { sortBy: by, sortDir: dir };
}

/** Trim and cap logbook search text; returns undefined when empty. */
export function normalizeLogbookSearchQuery(
  query?: string,
): string | undefined {
  const trimmed = query?.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, LOGBOOK_MAX_SEARCH_LENGTH);
}

/** Escape Postgres ILIKE wildcards so user input is matched literally. */
export function escapeLogbookIlikePattern(value: string): string {
  return value.replace(/[%_\\]/g, (char) => `\\${char}`);
}

export function buildLogbookSearchPattern(query: string): string {
  return `%${escapeLogbookIlikePattern(query)}%`;
}

export function normalizeLogbookListParams(
  params: LogbookListParams = {},
): Required<Pick<LogbookListParams, "page" | "pageSize">> &
  Omit<LogbookListParams, "page" | "pageSize"> {
  const page = Math.max(1, params.page ?? 1);
  // Allow up to LOGBOOK_EXPORT_MAX_ROWS so CSV backup can fetch full pages;
  // interactive UI still passes ≤ LOGBOOK_MAX_PAGE_SIZE (100).
  const pageSize = Math.min(
    LOGBOOK_EXPORT_MAX_ROWS,
    Math.max(10, params.pageSize ?? DEFAULT_LOGBOOK_PAGE_SIZE),
  );
  const query = normalizeLogbookSearchQuery(params.query);
  const enrichRealized = params.enrichRealized !== false;
  return { ...params, page, pageSize, query, enrichRealized };
}

export function buildLogbookPageCount(totalCount: number, pageSize: number) {
  return Math.max(1, Math.ceil(totalCount / pageSize));
}
