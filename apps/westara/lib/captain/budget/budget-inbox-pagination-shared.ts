/** Client-safe pagination helpers for the Actuals transaction inbox. */

export const BUDGET_INBOX_PAGE_SIZE_OPTIONS = [25, 50, 100] as const;

export const DEFAULT_BUDGET_INBOX_PAGE_SIZE = 25;

export const BUDGET_INBOX_MAX_PAGE_SIZE = 100;

/** Show pager chrome once the list exceeds the default page size. */
export const BUDGET_INBOX_PAGINATION_THRESHOLD = DEFAULT_BUDGET_INBOX_PAGE_SIZE;

export function clampBudgetInboxPageSize(pageSize: number): number {
  return Math.min(
    BUDGET_INBOX_MAX_PAGE_SIZE,
    Math.max(10, pageSize || DEFAULT_BUDGET_INBOX_PAGE_SIZE),
  );
}

export function buildBudgetInboxPageCount(
  totalCount: number,
  pageSize: number,
): number {
  const size = clampBudgetInboxPageSize(pageSize);
  if (totalCount <= 0) return 1;
  return Math.max(1, Math.ceil(totalCount / size));
}

export function sliceBudgetInboxPage<T>(
  rows: readonly T[],
  pageIndex: number,
  pageSize: number,
): { pageRows: T[]; pageCount: number; rangeStart: number; rangeEnd: number } {
  const size = clampBudgetInboxPageSize(pageSize);
  const pageCount = buildBudgetInboxPageCount(rows.length, size);
  const safeIndex = Math.min(Math.max(0, pageIndex), pageCount - 1);
  const start = safeIndex * size;
  const pageRows = rows.slice(start, start + size);
  return {
    pageRows,
    pageCount,
    rangeStart: rows.length === 0 ? 0 : start + 1,
    rangeEnd: start + pageRows.length,
  };
}

export function shouldShowBudgetInboxPagination(totalCount: number): boolean {
  return totalCount > BUDGET_INBOX_PAGINATION_THRESHOLD;
}
