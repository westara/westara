/**
 * Client-safe budget transaction rollup markers and aggregation dedupe.
 *
 * KEY INVARIANT (see also budget-transactions.ts and index.ts deletes):
 * - budget_entries rows with entryKind='variable', recurrence='', notes='Auto-rollup from transactions'
 *   are the authoritative carriers of Istwerte actuals for a bucket.
 * - Plan mutation paths (delete line, clear month, reclassify, entry delete) MUST NEVER
 *   DELETE these rows. Zero `planned` only. This guarantees tx-driven actuals are never
 *   orphaned from /budget/spend cards, KPIs, and trend.
 * - Rollup is always write-triggered from tx mutations.
 */

import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

export const BUDGET_TRANSACTION_ROLLUP_NOTES = "Auto-rollup from transactions";
export const BUDGET_LEGACY_MIGRATION_NOTES = "Migrated from manual actual";
/** Legacy aggregate actuals written by pre-transaction bank import save. */
export const BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES =
  "Bank CSV Supercharger import";
export const BUDGET_LEGACY_BUCKET_IMPORT_PREFIX = "legacy-bucket:";
export const BUDGET_ROLLUP_ENTRY_KIND = "variable";
export const BUDGET_ROLLUP_RECURRENCE = "";

export function isLegacyBucketMigrationImportHash(
  importHash: string | null | undefined,
): boolean {
  return (
    typeof importHash === "string" &&
    importHash.startsWith(BUDGET_LEGACY_BUCKET_IMPORT_PREFIX)
  );
}

/** Pre-transaction aggregate CSV row — skip when materializing lump-sum migration txs. */
export function isBudgetBankCsvLegacyEntry(row: {
  notes: string | null;
}): boolean {
  return row.notes === BUDGET_BANK_CSV_LEGACY_ENTRY_NOTES;
}

export type BudgetEntryBucketKey = string;

export function budgetEntryBucketKey(
  row: Pick<BudgetEntryRow, "year" | "month" | "category" | "flow">,
): BudgetEntryBucketKey {
  return `${row.year}:${row.month}:${row.category}:${row.flow}`;
}

/** Rollup row created by budget_transactions sync — authoritative actual for its bucket. */
export function isBudgetTransactionRollupEntry(row: {
  entryKind: string;
  recurrence: string | null;
  notes: string | null;
}): boolean {
  const recurrence = row.recurrence ?? "";
  return (
    row.entryKind === BUDGET_ROLLUP_ENTRY_KIND &&
    recurrence === BUDGET_ROLLUP_RECURRENCE &&
    row.notes === BUDGET_TRANSACTION_ROLLUP_NOTES
  );
}

/** Buckets where a transaction rollup row exists (legacy manual actuals must be ignored). */
export function collectBudgetRollupBuckets(
  entries: readonly Pick<
    BudgetEntryRow,
    | "year"
    | "month"
    | "category"
    | "flow"
    | "entryKind"
    | "recurrence"
    | "notes"
  >[],
): Set<BudgetEntryBucketKey> {
  const buckets = new Set<BudgetEntryBucketKey>();
  for (const row of entries) {
    if (isBudgetTransactionRollupEntry(row)) {
      buckets.add(budgetEntryBucketKey(row));
    }
  }
  return buckets;
}

/** Actual value to use in month/year totals — avoids rollup + legacy double-count. */
export function budgetEntryActualForAggregation(
  row: BudgetEntryRow,
  rollupBuckets: Set<BudgetEntryBucketKey>,
): number {
  const key = budgetEntryBucketKey(row);
  if (!rollupBuckets.has(key)) return row.actual;
  return isBudgetTransactionRollupEntry(row) ? row.actual : 0;
}

/** Planned still sums all forecast lines; actual uses rollup-aware dedupe. */
export function sumBudgetPlannedAndActual(
  entries: readonly BudgetEntryRow[],
  flow?: BudgetEntryRow["flow"],
): { planned: number; actual: number } {
  const rollupBuckets = collectBudgetRollupBuckets(entries);
  let planned = 0;
  let actual = 0;
  for (const row of entries) {
    if (flow != null && row.flow !== flow) continue;
    if (excludesFromBudgetTotals(row)) continue;
    planned += row.planned;
    actual += budgetEntryActualForAggregation(row, rollupBuckets);
  }
  return { planned, actual };
}

/** The rollup row a bucket already has, as the reconcile read it. */
export type BudgetRollupBucketState = {
  id: string;
  actual: number;
  notes: string | null;
};

const toCents = (value: number) => Math.round(value * 100);

/**
 * The buckets a rollup repair really changes: no rollup row yet, another
 * amount (to the cent; actuals are stored with 2 decimals), a row without the
 * rollup marker, or another entry in it still carrying an actual (the repair
 * zeroes those). Every other bucket is already right, and rewriting it would
 * only move its updated-at.
 */
export function changedBudgetRollupBucketKeys(
  writes: ReadonlyMap<string, { actual: number }>,
  rollups: ReadonlyMap<string, BudgetRollupBucketState>,
  nonZeroActualEntries: readonly { id: string; bucketKey: string }[],
): Set<string> {
  const strayActualBuckets = new Set<string>();
  for (const entry of nonZeroActualEntries) {
    if (!writes.has(entry.bucketKey)) continue;
    if (rollups.get(entry.bucketKey)?.id === entry.id) continue;
    strayActualBuckets.add(entry.bucketKey);
  }
  const changed = new Set<string>();
  for (const [key, write] of writes) {
    const rollup = rollups.get(key);
    if (
      !rollup ||
      toCents(rollup.actual) !== toCents(write.actual) ||
      rollup.notes !== BUDGET_TRANSACTION_ROLLUP_NOTES ||
      strayActualBuckets.has(key)
    ) {
      changed.add(key);
    }
  }
  return changed;
}

/** How many buckets a rollup repair changes; 0 lets the page keep its numbers. */
export function countBudgetRollupActualChanges(
  writes: ReadonlyMap<string, { actual: number }>,
  rollups: ReadonlyMap<string, BudgetRollupBucketState>,
  nonZeroActualEntries: readonly { id: string; bucketKey: string }[],
): number {
  return changedBudgetRollupBucketKeys(writes, rollups, nonZeroActualEntries)
    .size;
}

/** `year:month:category:flow`, with the category and flow as stored. */
export function legacyMigrationBucketKey(
  period: { year: number; month: number },
  category: string,
  flow: string,
): string {
  return `${period.year}:${period.month}:${category}:${flow}`;
}

/**
 * Buckets where a real booking now sits next to a legacy-migration row: the
 * only buckets the prune step changes. Mirrors its per-bucket read (same
 * month, exact category and flow), so the reconcile can skip that read for
 * every other bucket.
 */
export function legacyMigrationPruneBucketKeys(
  rows: readonly {
    date: string;
    category: string;
    flow: string;
    importHash: string | null;
  }[],
  periodOf: (date: string) => { year: number; month: number } | null,
): Set<string> {
  const migrations = new Set<string>();
  const lineItems = new Set<string>();
  for (const row of rows) {
    const period = periodOf(String(row.date));
    if (!period) continue;
    const key = legacyMigrationBucketKey(period, row.category, row.flow);
    if (isLegacyBucketMigrationImportHash(row.importHash)) migrations.add(key);
    else lineItems.add(key);
  }
  return new Set([...migrations].filter((key) => lineItems.has(key)));
}
