/** Client-side fetch helpers for budget line-item transactions. */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  type BudgetAccountCashFlow,
  parseBudgetAccountCashFlow,
} from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import type { BudgetBulkCategoryItem } from "@/lib/captain/budget/budget-bulk-category-shared";
import type { BudgetDuplicateListPair } from "@/lib/captain/budget/budget-duplicate-finder-shared";
import type { ImportBalanceParityResult } from "@/lib/captain/budget/budget-import-balance-parity-shared";
import { normalizeBudgetInboxSearchQuery } from "@/lib/captain/budget/budget-inbox-search-shared";
import { BUDGET_RECONCILE_ACCEPT_CHUNK } from "@/lib/captain/budget/budget-reconcile-shared";
import type {
  AccountStatementRow,
  BankImportStatementEnvelope,
} from "@/lib/captain/budget/budget-statement-shared";
import type {
  BudgetTransactionCreateInput,
  BudgetTransactionPatchInput,
  BudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
  withHouseholdPersonQuery,
} from "@/lib/household/ledger-scope-shared";

export class BudgetTransactionApiError extends Error {
  readonly status: number;
  readonly requestId?: string;
  readonly code?: string;

  constructor(
    message: string,
    status: number,
    options?: { requestId?: string; code?: string },
  ) {
    super(message);
    this.name = "BudgetTransactionApiError";
    this.status = status;
    this.requestId = options?.requestId;
    this.code = options?.code;
  }
}

/** Whether a failed write should be queued for a later outbox flush. */
export function isRetriableBudgetTransactionError(error: unknown): boolean {
  if (error instanceof BudgetTransactionApiError) {
    return (
      error.status >= 500 ||
      error.status === 408 ||
      error.status === 429 ||
      error.status === 0
    );
  }
  if (error instanceof CaptainFetchError) {
    return (
      error.status >= 500 ||
      error.status === 408 ||
      error.status === 429 ||
      error.status === 0
    );
  }
  return error instanceof TypeError;
}

/**
 * Flush failures that need user resolution (not silent retry forever).
 * Includes validation (400) so bad offline payloads surface in the conflict sheet.
 */
export function isBudgetOutboxConflictError(error: unknown): boolean {
  const status =
    error instanceof BudgetTransactionApiError
      ? error.status
      : error instanceof CaptainFetchError
        ? error.status
        : null;
  if (status == null) return false;
  return (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    status === 404 ||
    status === 409 ||
    status === 422
  );
}

function toBudgetTransactionApiError(
  err: unknown,
  fallback: string,
): BudgetTransactionApiError {
  if (err instanceof BudgetTransactionApiError) return err;
  if (err instanceof CaptainFetchError) {
    return new BudgetTransactionApiError(err.message || fallback, err.status, {
      requestId: err.requestId,
      code: err.code,
    });
  }
  if (err instanceof Error) {
    return new BudgetTransactionApiError(err.message || fallback, 0);
  }
  return new BudgetTransactionApiError(fallback, 0);
}

export type FetchBudgetTransactionsResult = {
  rows: BudgetTransactionRow[];
  hasMore: boolean;
  nextCursor: string | null;
  cashFlow?: BudgetAccountCashFlow | null;
  /** Year-All period count. Absent on month lists and cursor pages. */
  transferBookingCount?: number;
};

export function parseBudgetTransferBookingCount(
  value: unknown,
): number | undefined {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    return undefined;
  }
  return value;
}

export type FetchBudgetTransactionsFilters = {
  year?: number;
  month?: number;
  /** Exact category (canonical EN label). Year-All + category hits full year. */
  category?: string | null;
  /** Cash/`other` host UUID. */
  accountId?: string | null;
  /**
   * One account, full book. Portemonnaie Verlauf. Actuals still sends `year`.
   */
  unbounded?: boolean;
  cursor?: string | null;
  limit?: number;
  /** Year-All server scan. Capped at 64. Month lists ignore it. */
  search?: string | null;
  person?: string | null;
  /** Month preview: include cleared and split-identity import rows. */
  importImpact?: boolean;
};

/** Build query string for GET /api/budget/transactions — pure, unit-tested. */
export function buildBudgetTransactionsQuery(
  filters?: FetchBudgetTransactionsFilters,
): string {
  const params = new URLSearchParams();
  if (filters?.year != null) params.set("year", String(filters.year));
  if (filters?.month != null) params.set("month", String(filters.month));
  const category = filters?.category?.trim();
  if (category) params.set("category", category);
  const accountId = filters?.accountId?.trim();
  if (accountId) params.set("accountId", accountId);
  if (filters?.unbounded && accountId && filters.year == null) {
    params.set("unbounded", "1");
  }
  if (filters?.cursor) params.set("cursor", filters.cursor);
  if (filters?.limit != null) params.set("limit", String(filters.limit));
  if (filters?.importImpact) params.set("importImpact", "1");
  const search = normalizeBudgetInboxSearchQuery(filters?.search);
  if (search) params.set("search", search);
  const person = filters?.person;
  if (person !== undefined) {
    const filter = parseHouseholdPersonFilter(person);
    if (filter.kind !== "all") {
      params.set(
        HOUSEHOLD_PERSON_QUERY,
        serializeHouseholdPersonFilter(filter),
      );
    }
  }
  return params.toString();
}

export async function fetchBudgetTransactions(
  filters?: FetchBudgetTransactionsFilters,
  init?: RequestInit,
): Promise<BudgetTransactionRow[]> {
  const page = await fetchBudgetTransactionsPage(filters, init);
  return page.rows;
}

/** Year-All supports cursor paging; month/unfiltered returns a single page. */
export async function fetchBudgetTransactionsPage(
  filters?: FetchBudgetTransactionsFilters,
  init?: RequestInit,
): Promise<FetchBudgetTransactionsResult> {
  const qs = buildBudgetTransactionsQuery(filters);
  try {
    const data = await captainFetchJson<{
      rows?: BudgetTransactionRow[];
      hasMore?: boolean;
      nextCursor?: string | null;
      cashFlow?: unknown;
      transferBookingCount?: unknown;
    }>(
      withHouseholdPersonQuery(
        `/api/budget/transactions${qs ? `?${qs}` : ""}`,
        filters?.person,
      ),
      {
        cache: "no-store",
        ...init,
      },
    );
    if (!data?.rows) {
      throw new BudgetTransactionApiError("Could not load transactions.", 500);
    }
    return {
      rows: data.rows,
      hasMore: Boolean(data.hasMore),
      nextCursor: data.nextCursor ?? null,
      cashFlow: parseBudgetAccountCashFlow(data.cashFlow),
      transferBookingCount: parseBudgetTransferBookingCount(
        data.transferBookingCount,
      ),
    };
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not load transactions.");
  }
}

export async function fetchBudgetTransaction(
  id: string,
  person?: string | null,
  init?: RequestInit,
): Promise<BudgetTransactionRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetTransactionRow }>(
      withHouseholdPersonQuery(`/api/budget/transactions/${id}`, person),
      { cache: "no-store", ...init },
    );
    if (!data?.row) {
      throw new BudgetTransactionApiError("Could not load transaction.", 500);
    }
    return data.row;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not load transaction.");
  }
}

export async function createBudgetTransactionClient(
  input: BudgetTransactionCreateInput,
  person?: string | null,
): Promise<BudgetTransactionRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetTransactionRow }>(
      withHouseholdPersonQuery("/api/budget/transactions", person),
      { method: "POST", body: JSON.stringify(input) },
    );
    if (!data?.row) {
      throw new BudgetTransactionApiError("Could not save transaction", 500);
    }
    return data.row;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not save transaction");
  }
}

export async function patchBudgetTransactionClient(
  id: string,
  patch: BudgetTransactionPatchInput,
  person?: string | null,
): Promise<BudgetTransactionRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetTransactionRow }>(
      withHouseholdPersonQuery(`/api/budget/transactions/${id}`, person),
      { method: "PATCH", body: JSON.stringify(patch) },
    );
    if (!data?.row) {
      throw new BudgetTransactionApiError("Could not update transaction", 500);
    }
    return data.row;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not update transaction");
  }
}

export async function deleteBudgetTransactionClient(
  id: string,
  person?: string | null,
): Promise<BudgetTransactionRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetTransactionRow }>(
      withHouseholdPersonQuery(`/api/budget/transactions/${id}`, person),
      { method: "DELETE" },
    );
    if (!data?.row) {
      throw new BudgetTransactionApiError("Could not delete transaction", 500);
    }
    return data.row;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not delete transaction");
  }
}

export async function restoreBudgetReconcilePairsClient(
  pairIds: string[],
): Promise<{ rows: BudgetTransactionRow[]; restored: number }> {
  try {
    const data = await captainFetchJson<{
      rows?: BudgetTransactionRow[];
      restored?: number;
    }>(withHouseholdPersonQuery("/api/budget/transactions/reconcile/restore"), {
      method: "POST",
      body: JSON.stringify({ pairIds }),
    });
    return {
      rows: data.rows ?? [],
      restored: data.restored ?? pairIds.length,
    };
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not undo reconcile");
  }
}

export async function acceptBudgetReconcilePairsClient(
  pairs: { keepId: string; dropId: string }[],
): Promise<{ rows: BudgetTransactionRow[]; accepted: number }> {
  try {
    const rows: BudgetTransactionRow[] = [];
    let accepted = 0;
    for (let i = 0; i < pairs.length; i += BUDGET_RECONCILE_ACCEPT_CHUNK) {
      const chunk = pairs.slice(i, i + BUDGET_RECONCILE_ACCEPT_CHUNK);
      const data = await captainFetchJson<{
        rows?: BudgetTransactionRow[];
        accepted?: number;
      }>(withHouseholdPersonQuery("/api/budget/transactions/reconcile"), {
        method: "POST",
        body: JSON.stringify({ pairs: chunk }),
      });
      rows.push(...(data.rows ?? []));
      accepted += data.accepted ?? chunk.length;
    }
    return { rows, accepted };
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not reconcile transactions");
  }
}

export async function bulkCreateBudgetTransactionsClient(
  transactions: BudgetTransactionCreateInput[],
  options?: {
    statement?: BankImportStatementEnvelope;
    replaceFileImport?: boolean;
  },
): Promise<{
  rows: BudgetTransactionRow[];
  created: number;
  skipped: number;
  failed: number;
  replaced: number;
  refreshed: number;
  /** Holen/manual rows linked to one skipped bank line (F7b). */
  linked: number;
  statement: AccountStatementRow | null;
  starterRulesCreated: number;
  /** Westara balance vs statement closing after the save (null: none). */
  balanceParity: ImportBalanceParityResult | null;
}> {
  try {
    const data = await captainFetchJson<{
      rows?: BudgetTransactionRow[];
      created?: number;
      skipped?: number;
      failed?: number;
      replaced?: number;
      refreshed?: number;
      linked?: number;
      statement?: AccountStatementRow | null;
      starterRulesCreated?: number;
      balanceParity?: ImportBalanceParityResult | null;
    }>(withHouseholdPersonQuery("/api/budget/transactions"), {
      method: "POST",
      body: JSON.stringify({
        transactions,
        ...(options?.statement ? { statement: options.statement } : {}),
        ...(options?.replaceFileImport ? { replaceFileImport: true } : {}),
      }),
    });
    return {
      rows: data.rows ?? [],
      created: data.created ?? 0,
      skipped: data.skipped ?? 0,
      failed: data.failed ?? 0,
      replaced: data.replaced ?? 0,
      refreshed: data.refreshed ?? 0,
      linked: data.linked ?? 0,
      statement: data.statement ?? null,
      starterRulesCreated: data.starterRulesCreated ?? 0,
      balanceParity: data.balanceParity ?? null,
    };
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not import transactions");
  }
}

export async function bulkDeleteBudgetTransactionsClient(
  ids: string[],
): Promise<number> {
  if (ids.length === 0) return 0;
  try {
    const data = await captainFetchJson<{ deleted?: number }>(
      withHouseholdPersonQuery("/api/budget/transactions/bulk-delete"),
      {
        method: "POST",
        body: JSON.stringify({ ids }),
      },
    );
    return data.deleted ?? 0;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not delete transactions");
  }
}

/** Same as bulk delete, split into API-sized batches. */
export async function bulkDeleteBudgetTransactionsInChunks(
  ids: readonly string[],
  chunkSize: number,
): Promise<number> {
  if (ids.length === 0) return 0;
  const size = Math.max(1, chunkSize);
  let deleted = 0;
  for (let i = 0; i < ids.length; i += size) {
    deleted += await bulkDeleteBudgetTransactionsClient(ids.slice(i, i + size));
  }
  return deleted;
}

export async function bulkAssignBudgetTransactionsClient(
  ids: string[],
  accountId: string,
): Promise<number> {
  if (ids.length === 0) return 0;
  try {
    const data = await captainFetchJson<{ assigned?: number }>(
      withHouseholdPersonQuery("/api/budget/transactions/bulk-assign"),
      {
        method: "POST",
        body: JSON.stringify({ ids, accountId }),
      },
    );
    return data.assigned ?? 0;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not assign transactions");
  }
}

/** Same as bulk assign, split into API-sized batches. */
export async function bulkAssignBudgetTransactionsInChunks(
  ids: readonly string[],
  accountId: string,
  chunkSize: number,
): Promise<number> {
  if (ids.length === 0) return 0;
  const size = Math.max(1, chunkSize);
  let assigned = 0;
  for (let i = 0; i < ids.length; i += size) {
    assigned += await bulkAssignBudgetTransactionsClient(
      ids.slice(i, i + size),
      accountId,
    );
  }
  return assigned;
}

export async function listBudgetDuplicatePairsClient(input: {
  from: string;
  toExclusive: string;
  accountId?: string | null;
}): Promise<{ pairs: BudgetDuplicateListPair[]; scanned: number }> {
  const params = new URLSearchParams();
  params.set("from", input.from);
  params.set("toExclusive", input.toExclusive);
  if (input.accountId?.trim()) params.set("accountId", input.accountId.trim());
  try {
    return await captainFetchJson<{
      pairs: BudgetDuplicateListPair[];
      scanned: number;
    }>(
      withHouseholdPersonQuery(
        `/api/budget/transactions/duplicates?${params.toString()}`,
      ),
    );
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not list duplicates");
  }
}

/** Set categories in one request: all bookings change, or none do. */
export async function categorizeBudgetTransactionsClient(
  items: readonly BudgetBulkCategoryItem[],
): Promise<void> {
  if (items.length === 0) return;
  try {
    await captainFetchJson(
      withHouseholdPersonQuery("/api/budget/transactions/categorize"),
      { method: "POST", body: JSON.stringify({ items }) },
    );
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not set the category");
  }
}

export async function moveBudgetTransactionsClient(
  ids: readonly string[],
  accountId: string,
): Promise<number> {
  if (ids.length === 0) return 0;
  try {
    const data = await captainFetchJson<{ moved?: number }>(
      withHouseholdPersonQuery("/api/budget/transactions/move"),
      { method: "POST", body: JSON.stringify({ ids, accountId }) },
    );
    return data.moved ?? ids.length;
  } catch (err) {
    throw toBudgetTransactionApiError(err, "Could not move transactions");
  }
}
