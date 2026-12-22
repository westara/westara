import "server-only";

/**
 * Budget transaction rollups — actuals markers on budget_entries from line items.
 * CRUD lives in budget-transactions.ts; reconcile/accept in budget-transactions-reconcile.ts.
 */

import { and, eq, inArray, isNull, ne, or, type SQL, sql } from "drizzle-orm";
import {
  BUDGET_ACCOUNT_TRANSFER_STORED_CATEGORIES,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  BUDGET_LEGACY_MIGRATION_NOTES,
  BUDGET_ROLLUP_ENTRY_KIND,
  BUDGET_ROLLUP_RECURRENCE,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
  isBudgetBankCsvLegacyEntry,
  isBudgetTransactionRollupEntry,
  isLegacyBucketMigrationImportHash,
} from "@/lib/captain/budget/budget-rollup-shared";
import {
  type BudgetTransactionBucket,
  budgetMonthStartIso,
  budgetNextMonthStartIso,
  budgetNextYearStartIso,
  budgetTransactionBucketFromDate,
  budgetTxNum,
  budgetYearStartIso,
  collectRollupBucket,
  lastDayOfBudgetMonth,
  legacyBucketMigrationImportHash,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  type BudgetTransactionListCursor,
  periodFromBudgetTransactionDate,
} from "@/lib/captain/budget/budget-transactions-shared";
import {
  excludePortfolioAccountActualsClause,
  inboxVisibleClause,
} from "@/lib/captain/budget/budget-transactions-visibility";
import type { CaptainDb } from "@/lib/db";
import { budgetEntries, budgetTransactions } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const num = budgetTxNum;

/** Inclusive start / exclusive end on `date` — uses `budget_transactions_user_date_idx`. */
export function monthBucketClause(year: number, month: number) {
  return sql`${budgetTransactions.date} >= ${budgetMonthStartIso(year, month)} AND ${budgetTransactions.date} < ${budgetNextMonthStartIso(year, month)}`;
}

export function yearBucketClause(year: number) {
  return sql`${budgetTransactions.date} >= ${budgetYearStartIso(year)} AND ${budgetTransactions.date} < ${budgetNextYearStartIso(year)}`;
}

export { excludePortfolioAccountActualsClause, inboxVisibleClause };

/**
 * Newest-first page: rows strictly older than the cursor.
 * `cursor.createdAt` must carry microseconds
 * (`budgetTransactionCreatedAtExactSql`), not a `Date.toISOString()` value.
 */
export function budgetTransactionOlderThanCursorClause(
  cursor: BudgetTransactionListCursor,
): SQL {
  return sql`(
    ${budgetTransactions.date} < ${cursor.date}
    OR (
      ${budgetTransactions.date} = ${cursor.date}
      AND ${budgetTransactions.createdAt} < ${cursor.createdAt}::timestamptz
    )
    OR (
      ${budgetTransactions.date} = ${cursor.date}
      AND ${budgetTransactions.createdAt} = ${cursor.createdAt}::timestamptz
      AND ${budgetTransactions.id} < ${cursor.id}
    )
  )`;
}

/** Inclusive start / exclusive end on `date` — same btree as month/year buckets. */
export function dateRangeClause(from: string, toExclusive?: string) {
  if (toExclusive) {
    return sql`${budgetTransactions.date} >= ${from} AND ${budgetTransactions.date} < ${toExclusive}`;
  }
  return sql`${budgetTransactions.date} >= ${from}`;
}

/** Manual rows always count; reconciled bank imports and split identity rows are excluded. */
export function countsTowardRollupClause(): SQL {
  return and(
    or(
      eq(budgetTransactions.cleared, false),
      isNull(budgetTransactions.importHash),
    ),
    sql`${budgetTransactions.splitRole} is distinct from 'identity'`,
  ) as SQL;
}

/** Skip maps / remint / file↔AIS / statement Σ: identity + unsplit, never legs. */
export function occupiesImportSkipSlotClause(): SQL {
  return sql`${budgetTransactions.splitRole} is distinct from 'leg'`;
}

/** Statement check Σ is bank truth — same as skip-slot occupancy. */
export function countsTowardStatementClause(): SQL {
  return occupiesImportSkipSlotClause();
}

/** `?category=` matches unsplit/leg category. Identity leftover is never listed. */
export function inboxCategoryMatchClause(category: string): SQL {
  const categoryMatch = isBudgetAccountTransferCategory(category)
    ? inArray(budgetTransactions.category, [
        ...BUDGET_ACCOUNT_TRANSFER_STORED_CATEGORIES,
      ])
    : eq(budgetTransactions.category, category);
  return sql`(
    ${budgetTransactions.splitRole} is distinct from 'identity'
    and ${categoryMatch}
  )`;
}

/** Drop lump-sum migration txs when real line-items exist in the same bucket. */
async function pruneSupersededLegacyBucketMigrations(
  db: CaptainDb,
  userId: string,
  bucket: BudgetTransactionBucket,
): Promise<number> {
  const txs = await db
    .select({
      id: budgetTransactions.id,
      importHash: budgetTransactions.importHash,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.category, bucket.category),
        eq(budgetTransactions.flow, bucket.flow),
        monthBucketClause(bucket.year, bucket.month),
      ),
    );

  const migrationIds = txs
    .filter((tx) => isLegacyBucketMigrationImportHash(tx.importHash))
    .map((tx) => tx.id);
  const hasLineItems = txs.some(
    (tx) => !isLegacyBucketMigrationImportHash(tx.importHash),
  );

  if (!hasLineItems || migrationIds.length === 0) return 0;

  await db
    .delete(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        inArray(budgetTransactions.id, migrationIds),
      ),
    );

  await rollupActualForBucket(
    db,
    userId,
    bucket.year,
    bucket.month,
    bucket.category,
    bucket.flow,
  );

  return migrationIds.length;
}

export async function pruneSupersededLegacyBucketMigrationsForBuckets(
  db: CaptainDb,
  userId: string,
  buckets: Iterable<{
    date: string;
    category: string;
    flow: "income" | "expense";
  }>,
): Promise<number> {
  const seen = new Set<string>();
  let removed = 0;
  for (const bucket of buckets) {
    const periodBucket = budgetTransactionBucketFromDate(
      bucket.date,
      bucket.category,
      bucket.flow,
    );
    if (!periodBucket) continue;
    const key = `${periodBucket.year}:${periodBucket.month}:${periodBucket.category}:${periodBucket.flow}`;
    if (seen.has(key)) continue;
    seen.add(key);
    removed += await pruneSupersededLegacyBucketMigrations(
      db,
      userId,
      periodBucket,
    );
  }
  return removed;
}

type BudgetRollupActualWrite = {
  year: number;
  month: number;
  category: string;
  flow: "income" | "expense";
  actual: number;
};

const BUDGET_ROLLUP_UPSERT_CHUNK = 100;

/**
 * One statement per chunk on
 * `budget_entries_user_period_category_flow_unique`
 * (user, year, month, category, entry kind, recurrence, flow).
 * Two days in one month are one row. A second insert raises 23505 and
 * aborts the surrounding transaction. Planned stays on conflict.
 */
export async function upsertBudgetRollupActuals(
  db: CaptainDb,
  userId: string,
  rows: readonly BudgetRollupActualWrite[],
): Promise<
  Array<{
    id: string;
    year: number;
    month: number;
    category: string;
    flow: string;
  }>
> {
  const byKey = new Map<string, BudgetRollupActualWrite>();
  for (const row of rows) {
    byKey.set(`${row.year}:${row.month}:${row.category}:${row.flow}`, row);
  }
  const unique = [...byKey.values()];
  if (unique.length === 0) return [];

  const saved: Array<{
    id: string;
    year: number;
    month: number;
    category: string;
    flow: string;
  }> = [];

  for (
    let offset = 0;
    offset < unique.length;
    offset += BUDGET_ROLLUP_UPSERT_CHUNK
  ) {
    const chunk = unique.slice(offset, offset + BUDGET_ROLLUP_UPSERT_CHUNK);
    const written = await db
      .insert(budgetEntries)
      .values(
        chunk.map((row) => ({
          userId,
          year: row.year,
          month: row.month,
          category: row.category,
          flow: row.flow,
          entryKind: BUDGET_ROLLUP_ENTRY_KIND,
          recurrence: BUDGET_ROLLUP_RECURRENCE,
          planned: "0",
          actual: String(row.actual),
          notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
        })),
      )
      .onConflictDoUpdate({
        target: [
          budgetEntries.userId,
          budgetEntries.year,
          budgetEntries.month,
          budgetEntries.category,
          budgetEntries.entryKind,
          budgetEntries.recurrence,
          budgetEntries.flow,
        ],
        set: {
          actual: sql`excluded.actual`,
          notes: sql`excluded.notes`,
          updatedAt: new Date(),
        },
      })
      .returning({
        id: budgetEntries.id,
        year: budgetEntries.year,
        month: budgetEntries.month,
        category: budgetEntries.category,
        flow: budgetEntries.flow,
      });

    for (const row of written) {
      const flow = row.flow === "income" ? "income" : "expense";
      await clearLegacyActualsInBucket(
        db,
        userId,
        row.year,
        row.month,
        row.category,
        flow,
        row.id,
      );
    }
    saved.push(...written);
  }

  return saved;
}

export async function clearLegacyActualsInBucket(
  db: CaptainDb,
  userId: string,
  year: number,
  month: number,
  category: string,
  flow: "income" | "expense",
  keepEntryId: string,
): Promise<void> {
  await db
    .update(budgetEntries)
    .set({ actual: "0", updatedAt: new Date() })
    .where(
      and(
        eq(budgetEntries.userId, userId),
        eq(budgetEntries.year, year),
        eq(budgetEntries.month, month),
        eq(budgetEntries.category, category),
        eq(budgetEntries.flow, flow),
        ne(budgetEntries.id, keepEntryId),
      ),
    );
}

async function rollupActualForBucket(
  db: CaptainDb,
  userId: string,
  year: number,
  month: number,
  category: string,
  flow: "income" | "expense",
): Promise<void> {
  let actual = 0;
  if (!isBudgetAccountTransferCategory(category)) {
    const [sumRow] = await db
      .select({
        total: sql<string>`coalesce(sum(${budgetTransactions.amount}), 0)`,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.flow, flow),
          eq(budgetTransactions.category, category),
          monthBucketClause(year, month),
          countsTowardRollupClause(),
          excludePortfolioAccountActualsClause(),
        ),
      );
    actual = num(sumRow?.total) ?? 0;
  }

  if (actual === 0) {
    const [existing] = await db
      .update(budgetEntries)
      .set({
        actual: "0",
        notes: BUDGET_TRANSACTION_ROLLUP_NOTES,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(budgetEntries.userId, userId),
          eq(budgetEntries.year, year),
          eq(budgetEntries.month, month),
          eq(budgetEntries.category, category),
          eq(budgetEntries.flow, flow),
          eq(budgetEntries.entryKind, BUDGET_ROLLUP_ENTRY_KIND),
          eq(budgetEntries.recurrence, BUDGET_ROLLUP_RECURRENCE),
        ),
      )
      .returning({ id: budgetEntries.id });
    if (!existing) return;
    await clearLegacyActualsInBucket(
      db,
      userId,
      year,
      month,
      category,
      flow,
      existing.id,
    );
    return;
  }

  await upsertBudgetRollupActuals(db, userId, [
    { year, month, category, flow, actual },
  ]);
}

export async function rollupForTransaction(
  db: CaptainDb,
  userId: string,
  date: string,
  category: string,
  flow: "income" | "expense",
): Promise<void> {
  const period = periodFromBudgetTransactionDate(date);
  if (!period) return;
  await rollupActualForBucket(
    db,
    userId,
    period.year,
    period.month,
    category,
    flow,
  );
}

export async function rollupForTransactionChange(
  db: CaptainDb,
  userId: string,
  before: { date: string; category: string; flow: string } | null,
  after: { date: string; category: string; flow: string } | null,
): Promise<void> {
  const buckets = new Map<
    string,
    { date: string; category: string; flow: "income" | "expense" }
  >();
  for (const row of [before, after]) {
    if (!row) continue;
    const flow = row.flow === "income" ? "income" : "expense";
    const key = `${row.date}|${row.category}|${flow}`;
    buckets.set(key, { date: row.date, category: row.category, flow });
  }
  for (const bucket of buckets.values()) {
    await rollupForTransaction(
      db,
      userId,
      bucket.date,
      bucket.category,
      bucket.flow,
    );
  }
}

type LegacyBucket = {
  year: number;
  month: number;
  category: string;
  flow: "income" | "expense";
  actual: number;
};

/** Materialize legacy manual actuals as transactions when a bucket has none yet. */
export async function migrateLegacyBudgetActualsToTransactions(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ created: number; skipped: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const entries = await db
      .select()
      .from(budgetEntries)
      .where(eq(budgetEntries.userId, userId));

    const buckets = new Map<string, LegacyBucket>();

    for (const entry of entries) {
      const actual = num(entry.actual) ?? 0;
      if (actual <= 0) continue;
      if (
        isBudgetTransactionRollupEntry({
          entryKind: entry.entryKind,
          recurrence: entry.recurrence,
          notes: entry.notes,
        })
      ) {
        continue;
      }
      if (isBudgetBankCsvLegacyEntry({ notes: entry.notes })) {
        continue;
      }

      const flow = entry.flow === "income" ? "income" : "expense";
      const key = `${entry.year}:${entry.month}:${entry.category}:${flow}`;
      const bucket = buckets.get(key) ?? {
        year: entry.year,
        month: entry.month,
        category: entry.category,
        flow,
        actual: 0,
      };
      bucket.actual += actual;
      buckets.set(key, bucket);
    }

    let created = 0;
    let skipped = 0;

    for (const bucket of buckets.values()) {
      const [countRow] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.category, bucket.category),
            eq(budgetTransactions.flow, bucket.flow),
            monthBucketClause(bucket.year, bucket.month),
          ),
        );
      if ((countRow?.count ?? 0) > 0) {
        skipped++;
        continue;
      }

      const importHash = legacyBucketMigrationImportHash(
        bucket.year,
        bucket.month,
        bucket.category,
        bucket.flow,
      );
      const [dup] = await db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            eq(budgetTransactions.importHash, importHash),
          ),
        )
        .limit(1);
      if (dup) {
        skipped++;
        continue;
      }

      await db.insert(budgetTransactions).values({
        userId,
        date: lastDayOfBudgetMonth(bucket.year, bucket.month),
        payee: bucket.category,
        amount: String(bucket.actual),
        flow: bucket.flow,
        category: bucket.category,
        notes: BUDGET_LEGACY_MIGRATION_NOTES,
        importHash,
        cleared: false,
      });
      created++;
    }

    return { created, skipped };
  });
}

/** Recompute rollup rows for every transaction bucket (post-migration repair). */
export async function rebuildAllBudgetTransactionRollups(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ buckets: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const rows = await db
      .select({
        date: budgetTransactions.date,
        category: budgetTransactions.category,
        flow: budgetTransactions.flow,
      })
      .from(budgetTransactions)
      .where(eq(budgetTransactions.userId, userId));

    const buckets = new Map<
      string,
      { date: string; category: string; flow: "income" | "expense" }
    >();
    for (const row of rows) {
      collectRollupBucket(buckets, {
        date: String(row.date),
        category: row.category,
        flow: row.flow,
      });
    }

    await pruneSupersededLegacyBucketMigrationsForBuckets(
      db,
      userId,
      buckets.values(),
    );

    for (const bucket of buckets.values()) {
      await rollupForTransaction(
        db,
        userId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }

    return { buckets: buckets.size };
  });
}
