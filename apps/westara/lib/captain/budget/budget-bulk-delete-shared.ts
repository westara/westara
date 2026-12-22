/**
 * Pure helpers for bulk delete on /budget/spend: date range, selection,
 * the confirm summary and the chunked delete run. No React, no fetch.
 */

import { budgetInboxSignedTotal } from "@/lib/captain/budget/budget-inbox-list-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

/** One request per chunk: small enough to show progress and stay well inside the API cap. */
export const BUDGET_BULK_DELETE_CHUNK_SIZE = 200;

export const EMPTY_BUDGET_BULK_DATE_RANGE: BudgetBulkDateRange = {
  from: "",
  to: "",
};

type BulkRow = Pick<
  BudgetTransactionRow,
  "id" | "date" | "amount" | "flow" | "category" | "accountId"
>;

export type BudgetBulkDateRange = { from: string; to: string };

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;

function isoDayOrNull(value: string | null | undefined): string | null {
  const day = (value ?? "").trim();
  return ISO_DAY.test(day) ? day : null;
}

/** True when either bound is a valid ISO day. */
export function budgetBulkDateRangeIsActive(
  range: BudgetBulkDateRange,
): boolean {
  return isoDayOrNull(range.from) != null || isoDayOrNull(range.to) != null;
}

/**
 * Keep rows whose booking date lies in [from, to] (inclusive, ISO days).
 * An empty or invalid bound is open. A swapped range is read the right way round.
 */
export function filterBudgetRowsByDateRange<T extends Pick<BulkRow, "date">>(
  rows: readonly T[],
  range: BudgetBulkDateRange,
): T[] {
  let from = isoDayOrNull(range.from);
  let to = isoDayOrNull(range.to);
  if (from == null && to == null) return [...rows];
  if (from != null && to != null && from > to) [from, to] = [to, from];
  return rows.filter((row) => {
    const day = row.date.slice(0, 10);
    if (from != null && day < from) return false;
    if (to != null && day > to) return false;
    return true;
  });
}

/** Keep only ids that are still on screen: never delete what is not visible. */
export function pruneBudgetBulkSelection(
  selected: ReadonlySet<string>,
  visibleIds: ReadonlySet<string>,
): Set<string> {
  const next = new Set<string>();
  for (const id of selected) {
    if (visibleIds.has(id)) next.add(id);
  }
  return next;
}

export function toggleBudgetBulkId(
  selected: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(selected);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

/** Tick or untick a group of ids (the rows on the current page). */
export function setBudgetBulkIds(
  selected: ReadonlySet<string>,
  ids: readonly string[],
  checked: boolean,
): Set<string> {
  const next = new Set(selected);
  for (const id of ids) {
    if (checked) next.add(id);
    else next.delete(id);
  }
  return next;
}

export type BudgetBulkCheckState = "none" | "some" | "all";

export function budgetBulkCheckState(
  selected: ReadonlySet<string>,
  ids: readonly string[],
): BudgetBulkCheckState {
  if (ids.length === 0) return "none";
  let hit = 0;
  for (const id of ids) {
    if (selected.has(id)) hit += 1;
  }
  if (hit === 0) return "none";
  return hit === ids.length ? "all" : "some";
}

/** Tick every id between two rows (inclusive), in the order the list shows. */
export function selectBudgetBulkRange(
  selected: ReadonlySet<string>,
  orderedIds: readonly string[],
  anchorId: string,
  targetId: string,
  checked: boolean,
): Set<string> {
  const a = orderedIds.indexOf(anchorId);
  const b = orderedIds.indexOf(targetId);
  if (a < 0 || b < 0) return toggleBudgetBulkId(selected, targetId);
  const [lo, hi] = a <= b ? [a, b] : [b, a];
  return setBudgetBulkIds(selected, orderedIds.slice(lo, hi + 1), checked);
}

export type BudgetBulkSummary = {
  count: number;
  /** Income minus expense, the same convention as the list sum. Transfers count here. */
  total: number;
  firstDate: string | null;
  lastDate: string | null;
  accountCount: number;
  /** Distinct real account ids in the selection (for names in the confirm). */
  accountIds: string[];
  /** Selected bookings without an account. */
  unassignedCount: number;
};

export type BudgetBulkPreviewRow = {
  id: string;
  label: string;
  date: string;
  amount: string;
};

/** The first rows of the selection, in list order, for the confirm. */
export function previewBudgetBulkSelection<T extends { id: string }>(
  rows: readonly T[],
  selected: ReadonlySet<string>,
  limit: number,
): { rows: T[]; more: number } {
  const picked = rows.filter((row) => selected.has(row.id));
  return {
    rows: picked.slice(0, limit),
    more: Math.max(0, picked.length - limit),
  };
}

/** What the confirm shows: exact count, sum, date span and accounts of the selection. */
export function summarizeBudgetBulkSelection(
  rows: readonly BulkRow[],
  selected: ReadonlySet<string>,
): BudgetBulkSummary {
  const picked = rows.filter((row) => selected.has(row.id));
  const { total } = budgetInboxSignedTotal(picked, { includeTransfers: true });
  let firstDate: string | null = null;
  let lastDate: string | null = null;
  const accounts = new Set<string>();
  let unassignedCount = 0;
  for (const row of picked) {
    const day = row.date.slice(0, 10);
    if (firstDate == null || day < firstDate) firstDate = day;
    if (lastDate == null || day > lastDate) lastDate = day;
    accounts.add(row.accountId ?? "");
    if (!row.accountId) unassignedCount += 1;
  }
  return {
    count: picked.length,
    total,
    firstDate,
    lastDate,
    accountCount: accounts.size,
    accountIds: [...accounts].filter(Boolean).sort(),
    unassignedCount,
  };
}

export type BudgetBulkDeleteOutcome = {
  /** Chunks the server confirmed with the exact count. */
  deletedIds: string[];
  /** Chunks where the server count differed from the request: reload to know. */
  unverifiedIds: string[];
  /** Not attempted or failed: still in the book. */
  remainingIds: string[];
  /** Sum of the server counts. */
  deletedCount: number;
  error: unknown;
};

/**
 * Delete in order, chunk by chunk, and stop at the first failed chunk.
 * `deleteChunk` returns the server's deleted count. A chunk is only "deleted"
 * when that count equals the ids sent; anything else is "unverified" and the
 * caller reloads from the server instead of guessing.
 */
export async function runBudgetBulkDelete(
  ids: readonly string[],
  deleteChunk: (chunk: string[]) => Promise<number>,
  options: {
    chunkSize?: number;
    onProgress?: (done: number, total: number) => void;
  } = {},
): Promise<BudgetBulkDeleteOutcome> {
  const unique = [...new Set(ids)];
  const size = Math.max(1, options.chunkSize ?? BUDGET_BULK_DELETE_CHUNK_SIZE);
  const outcome: BudgetBulkDeleteOutcome = {
    deletedIds: [],
    unverifiedIds: [],
    remainingIds: [],
    deletedCount: 0,
    error: null,
  };
  options.onProgress?.(0, unique.length);
  for (let i = 0; i < unique.length; i += size) {
    const chunk = unique.slice(i, i + size);
    try {
      const deleted = await deleteChunk(chunk);
      outcome.deletedCount += deleted;
      if (deleted === chunk.length) outcome.deletedIds.push(...chunk);
      else outcome.unverifiedIds.push(...chunk);
    } catch (error) {
      outcome.error = error;
      outcome.remainingIds = unique.slice(i);
      return outcome;
    }
    options.onProgress?.(
      Math.min(unique.length, i + chunk.length),
      unique.length,
    );
  }
  return outcome;
}

export type BudgetBulkResultKind =
  | "success"
  | "error-nothing-deleted"
  | "partial"
  | "unverified";

/** Which result the dialog shows. */
export function classifyBudgetBulkOutcome(
  outcome: BudgetBulkDeleteOutcome,
): BudgetBulkResultKind {
  if (outcome.error != null) {
    return outcome.deletedCount === 0 && outcome.unverifiedIds.length === 0
      ? "error-nothing-deleted"
      : "partial";
  }
  return outcome.unverifiedIds.length > 0 ? "unverified" : "success";
}
