import "server-only";

import { DomainError } from "@/lib/api/domain-error-shared";
import { storedAccountIbanLast4 } from "@/lib/captain/accounts/account-iban-shared";
import type { BankImportProductKind } from "@/lib/captain/budget/bank-import-card-signal-shared";
import { bankImportAccountProductKind } from "@/lib/captain/budget/budget-import-label-shared";

/**
 * Budget reconcile — period repair, consistency checks, accept import/manual pairs.
 */

import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  BUDGET_EXPENSE_CATEGORY_VALUES,
  BUDGET_INCOME_CATEGORY_VALUES,
  isBudgetAccountTransferCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { buildReconcileDropImportHash } from "@/lib/captain/budget/budget-import-source-display-shared";
import {
  buildBudgetReconcileRestoreUpdates,
  hasDuplicateIds,
  isImportedBudgetTransaction,
  isValidReconcileRestoreGroup,
  reconcileRestoreKeepRevert,
  resolveBudgetReconcileAcceptKind,
  resolveReconcileAcceptPairId,
  resolveReconcileDropRehome,
} from "@/lib/captain/budget/budget-reconcile-shared";
import {
  BUDGET_ROLLUP_ENTRY_KIND,
  BUDGET_ROLLUP_RECURRENCE,
  BUDGET_TRANSACTION_ROLLUP_NOTES,
  changedBudgetRollupBucketKeys,
  isBudgetTransactionRollupEntry,
  legacyMigrationBucketKey,
  legacyMigrationPruneBucketKeys,
} from "@/lib/captain/budget/budget-rollup-shared";
import { touchBudgetRuleApplied } from "@/lib/captain/budget/budget-rules";
import {
  type BudgetRuleRow,
  findMatchingBudgetRule,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  budgetTxNum,
  collectRollupBucket,
  mapBudgetTransactionRow,
  rollupBucketPeriodKey,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  countsTowardRollupClause,
  excludePortfolioAccountActualsClause,
  monthBucketClause,
  pruneSupersededLegacyBucketMigrationsForBuckets,
  rollupForTransaction,
  rollupForTransactionChange,
  upsertBudgetRollupActuals,
  yearBucketClause,
} from "@/lib/captain/budget/budget-transactions-rollup";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { periodFromBudgetTransactionDate } from "@/lib/captain/budget/budget-transactions-shared";
import { revealBudgetTransactionRows } from "@/lib/captain/crypto/household-envelope";
import type { CaptainDb } from "@/lib/db";
import {
  accounts,
  budgetEntries,
  budgetRules,
  budgetTransactions,
} from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";
import type {
  BudgetReconcileAcceptInput,
  BudgetReconcileRestoreInput,
} from "@/lib/validations";

const num = budgetTxNum;
const mapRow = mapBudgetTransactionRow;

async function loadBudgetRulesForDb(
  db: CaptainDb,
  userId: string,
): Promise<BudgetRuleRow[]> {
  const rows = await db
    .select()
    .from(budgetRules)
    .where(eq(budgetRules.userId, userId))
    .orderBy(desc(budgetRules.priority), desc(budgetRules.createdAt));

  return rows.map((row) => ({
    id: row.id,
    payeeContains: row.payeeContains,
    amountMin: num(row.amountMin),
    amountMax: num(row.amountMax),
    category: row.category,
    flow: row.flow === "income" ? "income" : "expense",
    priority: row.priority,
    lastAppliedAt: row.lastAppliedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  }));
}

/**
 * Reconcile / repair rollup markers for a specific period (or all if omitted).
 * Re-runs the tx → rollup math for every bucket in scope, and zeros leftover
 * Auto-rollup actuals when the month no longer has transactions.
 * Idempotent. Recovers from wipes, date moves, and test leftovers.
 */
export async function reconcileBudgetActualsForPeriod(
  actorUserId: string,
  year?: number,
  month?: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ buckets: number; changed: number }> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  return withHouseholdLedgerWrite(scope, async (db) => {
    const txConditions = [eq(budgetTransactions.userId, userId)];
    if (year != null && month != null) {
      txConditions.push(monthBucketClause(year, month));
    } else if (year != null) {
      txConditions.push(yearBucketClause(year));
    }

    const txRows = await db
      .select({
        date: budgetTransactions.date,
        category: budgetTransactions.category,
        flow: budgetTransactions.flow,
        importHash: budgetTransactions.importHash,
      })
      .from(budgetTransactions)
      .where(and(...txConditions));

    const buckets = new Map<
      string,
      { date: string; category: string; flow: "income" | "expense" }
    >();
    for (const row of txRows) {
      collectRollupBucket(buckets, {
        date: String(row.date),
        category: row.category,
        flow: row.flow === "income" ? "income" : "expense",
      });
    }

    // Months with leftover Auto-rollup actuals and no txs must still be
    // visited — otherwise Ist/KPIs stay after a wipe, date move, or test import.
    // The prune reads each bucket's bookings; these rows already say which
    // buckets have something to prune, so only those are read again.
    const pruneKeys = legacyMigrationPruneBucketKeys(
      txRows.map((row) => ({ ...row, date: String(row.date) })),
      periodFromBudgetTransactionDate,
    );
    let pruned = 0;
    if (pruneKeys.size > 0) {
      pruned = await pruneSupersededLegacyBucketMigrationsForBuckets(
        db,
        userId,
        [...buckets.values()].filter((bucket) => {
          const period = periodFromBudgetTransactionDate(bucket.date);
          return (
            period != null &&
            pruneKeys.has(
              legacyMigrationBucketKey(period, bucket.category, bucket.flow),
            )
          );
        }),
      );
    }

    const sumRows = await db
      .select({
        year: sql<number>`extract(year from ${budgetTransactions.date})::int`,
        month: sql<number>`extract(month from ${budgetTransactions.date})::int`,
        category: budgetTransactions.category,
        flow: budgetTransactions.flow,
        total: sql<string>`coalesce(sum(${budgetTransactions.amount}), 0)`,
      })
      .from(budgetTransactions)
      .where(
        and(
          ...txConditions,
          countsTowardRollupClause(),
          excludePortfolioAccountActualsClause(),
        ),
      )
      .groupBy(
        sql`extract(year from ${budgetTransactions.date})`,
        sql`extract(month from ${budgetTransactions.date})`,
        budgetTransactions.category,
        budgetTransactions.flow,
      );

    const actualByBucket = new Map<
      string,
      {
        year: number;
        month: number;
        category: string;
        flow: "income" | "expense";
        actual: number;
      }
    >();
    for (const row of sumRows) {
      const flow = row.flow === "income" ? "income" : "expense";
      const actual = isBudgetAccountTransferCategory(row.category)
        ? 0
        : (num(row.total) ?? 0);
      const key = rollupBucketPeriodKey(
        row.year,
        row.month,
        row.category,
        flow,
      );
      actualByBucket.set(key, {
        year: row.year,
        month: row.month,
        category: row.category,
        flow,
        actual,
      });
    }

    const entryConditions = [
      eq(budgetEntries.userId, userId),
      eq(budgetEntries.entryKind, BUDGET_ROLLUP_ENTRY_KIND),
      eq(budgetEntries.recurrence, BUDGET_ROLLUP_RECURRENCE),
    ];
    if (year != null && month != null) {
      entryConditions.push(
        eq(budgetEntries.year, year),
        eq(budgetEntries.month, month),
      );
    } else if (year != null) {
      entryConditions.push(eq(budgetEntries.year, year));
    }

    const rollupRows = await db
      .select({
        id: budgetEntries.id,
        year: budgetEntries.year,
        month: budgetEntries.month,
        category: budgetEntries.category,
        flow: budgetEntries.flow,
        notes: budgetEntries.notes,
        actual: budgetEntries.actual,
      })
      .from(budgetEntries)
      .where(and(...entryConditions));

    const rollupByBucket = new Map<
      string,
      {
        id: string;
        notes: string | null;
        actual: number;
        year: number;
        month: number;
        category: string;
        flow: "income" | "expense";
      }
    >();
    for (const row of rollupRows) {
      const flow = row.flow === "income" ? "income" : "expense";
      const key = rollupBucketPeriodKey(
        row.year,
        row.month,
        row.category,
        flow,
      );
      const existing = rollupByBucket.get(key);
      if (
        !existing ||
        (row.notes === BUDGET_TRANSACTION_ROLLUP_NOTES &&
          existing.notes !== BUDGET_TRANSACTION_ROLLUP_NOTES)
      ) {
        rollupByBucket.set(key, {
          id: row.id,
          notes: row.notes,
          actual: num(row.actual) ?? 0,
          year: row.year,
          month: row.month,
          category: row.category,
          flow,
        });
      }
    }

    const writes = new Map<
      string,
      {
        year: number;
        month: number;
        category: string;
        flow: "income" | "expense";
        actual: number;
      }
    >();
    for (const bucket of buckets.values()) {
      const period = periodFromBudgetTransactionDate(bucket.date);
      if (!period) continue;
      const key = rollupBucketPeriodKey(
        period.year,
        period.month,
        bucket.category,
        bucket.flow,
      );
      const actual = actualByBucket.get(key)?.actual ?? 0;
      if (!rollupByBucket.has(key) && actual === 0) continue;
      writes.set(key, {
        year: period.year,
        month: period.month,
        category: bucket.category,
        flow: bucket.flow,
        actual,
      });
    }

    for (const [key, rollup] of rollupByBucket) {
      if (writes.has(key) || actualByBucket.has(key) || rollup.actual === 0) {
        continue;
      }
      writes.set(key, {
        year: rollup.year,
        month: rollup.month,
        category: rollup.category,
        flow: rollup.flow,
        actual: 0,
      });
    }

    // Read before the upsert: it rewrites every bucket and zeroes other
    // actuals in it, so only the state before says what really moves.
    const periodEntryConditions = [eq(budgetEntries.userId, userId)];
    if (year != null) periodEntryConditions.push(eq(budgetEntries.year, year));
    if (year != null && month != null) {
      periodEntryConditions.push(eq(budgetEntries.month, month));
    }
    const nonZeroActualRows =
      writes.size === 0
        ? []
        : await db
            .select({
              id: budgetEntries.id,
              year: budgetEntries.year,
              month: budgetEntries.month,
              category: budgetEntries.category,
              flow: budgetEntries.flow,
            })
            .from(budgetEntries)
            .where(
              and(...periodEntryConditions, sql`${budgetEntries.actual} <> 0`),
            );
    const changedKeys = changedBudgetRollupBucketKeys(
      writes,
      rollupByBucket,
      nonZeroActualRows.map((row) => ({
        id: row.id,
        bucketKey: rollupBucketPeriodKey(
          row.year,
          row.month,
          row.category,
          row.flow === "income" ? "income" : "expense",
        ),
      })),
    );

    // Only buckets that move are written. The rest already hold their sum, so
    // a visit with nothing new writes nothing (and keeps their updated-at).
    if (changedKeys.size > 0) {
      await upsertBudgetRollupActuals(
        db,
        userId,
        [...changedKeys].flatMap((key) => {
          const write = writes.get(key);
          return write ? [write] : [];
        }),
      );
    }
    return { buckets: writes.size, changed: pruned + changedKeys.size };
  });
}

/**
 * Lightweight consistency diagnostics for budget Ist/Plan data.
 * Returns hints for the edge cases identified in review (orphan txs without
 * rollup marker, sum mismatches, non-canonical cats in entries, ghost zeros,
 * rollups with actual but no matching tx sum, etc).
 * Safe to call; does not mutate.
 */
export async function checkBudgetConsistency(
  actorUserId: string,
  _year?: number,
  _month?: number,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  orphanTxBuckets: number;
  mismatchedRollups: number;
  leftoverRollups: number;
  ghostZeroRollups: number;
  nonCanonicalEntries: number;
  details: string[];
}> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return {
      orphanTxBuckets: 0,
      mismatchedRollups: 0,
      leftoverRollups: 0,
      ghostZeroRollups: 0,
      nonCanonicalEntries: 0,
      details: [],
    };
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const details: string[] = [];
    let orphanTxBuckets = 0;
    let mismatchedRollups = 0;
    let leftoverRollups = 0;
    let ghostZeroRollups = 0;
    let nonCanonicalEntries = 0;

    const CANONICAL = new Set<string>([
      ...BUDGET_EXPENSE_CATEGORY_VALUES,
      ...BUDGET_INCOME_CATEGORY_VALUES,
    ]);

    const entries = await db
      .select()
      .from(budgetEntries)
      .where(ledgerUserIdPredicate(budgetEntries.userId, scope.filterUserIds))
      .limit(2000);
    const txs = await db
      .select()
      .from(budgetTransactions)
      .where(
        ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
      )
      .limit(2000);

    for (const e of entries) {
      if (
        (num(e.planned) ?? 0) === 0 &&
        (num(e.actual) ?? 0) === 0 &&
        isBudgetTransactionRollupEntry({
          entryKind: e.entryKind,
          recurrence: e.recurrence,
          notes: e.notes,
        })
      ) {
        ghostZeroRollups++;
      }
      const cat = e.category;
      if (
        CANONICAL.size > 5 &&
        !CANONICAL.has(cat) &&
        !isBudgetAccountTransferCategory(cat)
      ) {
        nonCanonicalEntries++;
      }
    }

    const rollupMarkers = new Set(
      entries
        .filter((e) =>
          isBudgetTransactionRollupEntry({
            entryKind: e.entryKind,
            recurrence: e.recurrence,
            notes: e.notes,
          }),
        )
        .map((e) => `${e.userId}:${e.year}:${e.month}:${e.category}:${e.flow}`),
    );

    const txBuckets = new Map<string, number>();
    for (const t of txs) {
      const p = periodFromBudgetTransactionDate(String(t.date));
      if (!p) continue;
      const key = `${t.userId}:${p.year}:${p.month}:${t.category}:${t.flow}`;
      txBuckets.set(key, (txBuckets.get(key) ?? 0) + 1);
    }

    for (const [k, cnt] of txBuckets) {
      if (cnt > 0 && !rollupMarkers.has(k)) {
        orphanTxBuckets++;
        if (details.length < 5) details.push(`orphan: ${k}`);
      }
    }

    const txSumByBucket = new Map<string, number>();
    for (const t of txs) {
      if (t.cleared && t.importHash?.trim()) continue;
      const p = periodFromBudgetTransactionDate(String(t.date));
      if (!p) continue;
      if (isBudgetAccountTransferCategory(t.category)) continue;
      const key = `${t.userId}:${p.year}:${p.month}:${t.category}:${t.flow}`;
      txSumByBucket.set(
        key,
        (txSumByBucket.get(key) ?? 0) + (num(t.amount) ?? 0),
      );
    }

    for (const e of entries) {
      if (
        !isBudgetTransactionRollupEntry({
          entryKind: e.entryKind,
          recurrence: e.recurrence,
          notes: e.notes,
        })
      ) {
        continue;
      }
      const key = `${e.userId}:${e.year}:${e.month}:${e.category}:${e.flow}`;
      const actual = num(e.actual) ?? 0;
      const txSum = txSumByBucket.get(key) ?? 0;
      if (actual === txSum) continue;
      mismatchedRollups++;
      if (txSum === 0 && actual !== 0) leftoverRollups++;
      if (details.length < 8) {
        details.push(`mismatch: ${key} entry=${actual} tx=${txSum}`);
      }
    }

    if (orphanTxBuckets > 0)
      details.push(`${orphanTxBuckets} tx buckets lack rollup marker`);
    if (leftoverRollups > 0)
      details.push(`${leftoverRollups} leftover rollups with no transactions`);
    if (ghostZeroRollups > 0)
      details.push(`${ghostZeroRollups} ghost zero rollups`);
    if (nonCanonicalEntries > 0)
      details.push(`${nonCanonicalEntries} non-canonical cats in entries`);

    return {
      orphanTxBuckets,
      mismatchedRollups,
      leftoverRollups,
      ghostZeroRollups,
      nonCanonicalEntries,
      details,
    };
  });
}

export async function acceptBudgetReconcilePairs(
  actorUserId: string,
  input: BudgetReconcileAcceptInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    throw new DomainError("INVALID_RECONCILE_PAIR");
  }
  return withHouseholdLedgerWrite(scope, async (db) => {
    const updated: BudgetTransactionRow[] = [];
    const rulesByOwner = new Map<string, BudgetRuleRow[]>();
    const rollupBuckets = new Map<
      string,
      {
        userId: string;
        date: string;
        category: string;
        flow: "income" | "expense";
      }
    >();
    const collectOwned = (row: {
      userId: string;
      date: unknown;
      category: string;
      flow: string;
    }) => {
      const flow = row.flow === "income" ? "income" : "expense";
      const date = String(row.date);
      rollupBuckets.set(`${row.userId}|${date}|${row.category}|${flow}`, {
        userId: row.userId,
        date,
        category: row.category,
        flow,
      });
    };
    const allIds = input.pairs.flatMap((pair) => [pair.keepId, pair.dropId]);
    if (hasDuplicateIds(allIds)) {
      throw new DomainError("INVALID_RECONCILE_PAIR");
    }
    const loaded = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          inArray(budgetTransactions.id, allIds),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      );
    const revealedLoaded = await revealBudgetTransactionRows(loaded);
    const loadedById = new Map(revealedLoaded.map((row) => [row.id, row]));
    const involvedAccountIds = [
      ...new Set(
        revealedLoaded
          .map((row) => row.accountId?.trim())
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const accountIbanLast4ById = new Map<string, string | null>();
    const accountProductKindById = new Map<
      string,
      BankImportProductKind | null
    >();
    if (involvedAccountIds.length > 0) {
      const listed = await db
        .select({
          id: accounts.id,
          name: accounts.name,
          accountType: accounts.accountType,
          ibanLast4: accounts.ibanLast4,
          iban: accounts.iban,
        })
        .from(accounts)
        .where(
          and(
            inArray(accounts.id, involvedAccountIds),
            ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
          ),
        );
      for (const account of listed) {
        accountIbanLast4ById.set(account.id, storedAccountIbanLast4(account));
        accountProductKindById.set(
          account.id,
          bankImportAccountProductKind(account),
        );
      }
    }
    const reconcileContext = { accountIbanLast4ById, accountProductKindById };

    for (const pair of input.pairs) {
      const imported = loadedById.get(pair.keepId);
      const manual = loadedById.get(pair.dropId);
      if (!imported || !manual) {
        throw new DomainError("INVALID_RECONCILE_PAIR");
      }
      if (imported.userId !== manual.userId) {
        throw new DomainError("INVALID_RECONCILE_PAIR");
      }
      if (
        !canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: imported.userId,
          filter: scope.filter,
        })
      ) {
        throw new HouseholdWriteAccessError();
      }
      const ownerId = imported.userId;

      const keepRow = mapRow({ ...imported, date: String(imported.date) });
      const dropRow = mapRow({ ...manual, date: String(manual.date) });
      const kind = resolveBudgetReconcileAcceptKind(
        keepRow,
        dropRow,
        reconcileContext,
      );
      if (!kind) {
        continue;
      }

      collectOwned(imported);
      collectOwned(manual);

      let rules = rulesByOwner.get(ownerId);
      if (!rules) {
        rules = await loadBudgetRulesForDb(db, ownerId);
        rulesByOwner.set(ownerId, rules);
      }

      const keepImported = isImportedBudgetTransaction(keepRow);
      let previousKeep: {
        category: string;
        flow: "income" | "expense";
      } | null = null;
      if (kind === "import-manual" && keepImported && rules.length > 0) {
        const flow = imported.flow === "income" ? "income" : "expense";
        const amount = num(imported.amount) ?? 0;
        const match = findMatchingBudgetRule(rules, {
          payee: imported.payee,
          amount,
          flow,
        });
        if (match && match.category !== imported.category) {
          const before = {
            date: String(imported.date),
            category: imported.category,
            flow: imported.flow,
          };
          previousKeep = {
            category: imported.category,
            flow,
          };
          const [ruled] = await db
            .update(budgetTransactions)
            .set({
              category: match.category,
              flow: match.flow,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(budgetTransactions.id, pair.keepId),
                eq(budgetTransactions.userId, ownerId),
              ),
            )
            .returning();
          if (ruled) {
            await touchBudgetRuleApplied(db, ownerId, match.id);
            collectOwned(ruled);
            await rollupForTransactionChange(db, ownerId, before, {
              date: String(ruled.date),
              category: ruled.category,
              flow: ruled.flow,
            });
          } else {
            previousKeep = null;
          }
        }
      }

      // Second drop onto the same keep: keep its pair id so the first drop
      // stays a sound twin (1 keep + N drops).
      const keepPairId = imported.transferPairId?.trim() || null;
      const pairRows = keepPairId
        ? await db
            .select({
              id: budgetTransactions.id,
              cleared: budgetTransactions.cleared,
            })
            .from(budgetTransactions)
            .where(
              and(
                eq(budgetTransactions.userId, ownerId),
                eq(budgetTransactions.transferPairId, keepPairId),
              ),
            )
        : [];
      const { pairId, dropHashId } = resolveReconcileAcceptPairId({
        keepId: pair.keepId,
        keepPairId,
        pairRows,
        mint: randomUUID,
      });
      const [kept] = await db
        .update(budgetTransactions)
        .set({
          transferPairId: pairId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.id, pair.keepId),
            eq(budgetTransactions.userId, ownerId),
          ),
        )
        .returning();

      // S2-5: a drop that heads an earlier group brings its drops along.
      const dropPairId = manual.transferPairId?.trim() || null;
      const dropPairRows =
        dropPairId && dropPairId !== pairId
          ? await db
              .select({
                id: budgetTransactions.id,
                cleared: budgetTransactions.cleared,
                importHash: budgetTransactions.importHash,
                updatedAt: budgetTransactions.updatedAt,
              })
              .from(budgetTransactions)
              .where(
                and(
                  eq(budgetTransactions.userId, ownerId),
                  eq(budgetTransactions.transferPairId, dropPairId),
                ),
              )
          : [];
      const rehome = resolveReconcileDropRehome({
        dropId: pair.dropId,
        dropPairId,
        newPairId: pairId,
        pairRows: dropPairRows,
      });
      for (const row of rehome?.rows ?? []) {
        await db
          .update(budgetTransactions)
          .set({
            transferPairId: pairId,
            importHash: row.importHash,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetTransactions.id, row.id),
              eq(budgetTransactions.userId, ownerId),
            ),
          );
      }

      const dropHash =
        dropRow.importHash?.trim() ||
        buildReconcileDropImportHash(dropHashId, previousKeep);
      const [dropped] = await db
        .update(budgetTransactions)
        .set({
          cleared: true,
          importHash: dropHash,
          transferPairId: pairId,
          ...(rehome?.dropRevert ?? {}),
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.id, pair.dropId),
            eq(budgetTransactions.userId, ownerId),
          ),
        )
        .returning();
      if (!kept || !dropped) {
        throw new DomainError("INVALID_RECONCILE_PAIR");
      }
      collectOwned(dropped);
      const revealedPair = await revealBudgetTransactionRows([kept, dropped]);
      for (const row of revealedPair) {
        updated.push(mapRow({ ...row, date: String(row.date) }));
      }
    }

    if (updated.length === 0) {
      throw new DomainError("INVALID_RECONCILE_PAIR");
    }

    for (const bucket of rollupBuckets.values()) {
      await rollupForTransaction(
        db,
        bucket.userId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }

    return updated;
  });
}

/** Undo accept: un-clear every drop of the pair id (1 keep + N drops), free the keep, refresh rollups. */
export async function restoreBudgetReconcilePairs(
  actorUserId: string,
  input: BudgetReconcileRestoreInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    throw new DomainError("RECONCILE_RESTORE_NOT_FOUND", { httpStatus: 404 });
  }
  return withHouseholdLedgerWrite(scope, async (db) => {
    const pairIds = [...new Set(input.pairIds)];
    const existing = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          inArray(budgetTransactions.transferPairId, pairIds),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      );

    const byPairId = new Map<string, typeof existing>();
    for (const row of existing) {
      const pairId = row.transferPairId?.trim();
      if (!pairId) continue;
      const group = byPairId.get(pairId) ?? [];
      group.push(row);
      byPairId.set(pairId, group);
    }

    for (const pairId of pairIds) {
      const group = byPairId.get(pairId) ?? [];
      if (!isValidReconcileRestoreGroup(group)) {
        throw new DomainError("RECONCILE_RESTORE_NOT_FOUND", {
          httpStatus: 404,
        });
      }
      const ownerId = group[0]?.userId;
      if (!ownerId || group.some((row) => row.userId !== ownerId)) {
        throw new DomainError("RECONCILE_RESTORE_NOT_FOUND", {
          httpStatus: 404,
        });
      }
      if (
        !canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: ownerId,
          filter: scope.filter,
        })
      ) {
        throw new HouseholdWriteAccessError();
      }
    }

    const updated: BudgetTransactionRow[] = [];
    const rollupBuckets = new Map<
      string,
      {
        userId: string;
        date: string;
        category: string;
        flow: "income" | "expense";
      }
    >();
    const collectOwned = (row: {
      userId: string;
      date: unknown;
      category: string;
      flow: string;
    }) => {
      const flow = row.flow === "income" ? "income" : "expense";
      const date = String(row.date);
      rollupBuckets.set(`${row.userId}|${date}|${row.category}|${flow}`, {
        userId: row.userId,
        date,
        category: row.category,
        flow,
      });
    };

    for (const pairId of pairIds) {
      const group = byPairId.get(pairId);
      if (!group) {
        throw new DomainError("RECONCILE_RESTORE_NOT_FOUND", {
          httpStatus: 404,
        });
      }
      // 1 keep + N drops: revert from the earliest drop that recorded it.
      const keepRevert = reconcileRestoreKeepRevert(group);
      for (const before of group) {
        collectOwned(before);
        const patch = buildBudgetReconcileRestoreUpdates({
          cleared: before.cleared,
          importHash: before.importHash,
        });
        const revertKeep = before.cleared ? null : keepRevert;
        const [row] = await db
          .update(budgetTransactions)
          .set({
            ...patch,
            ...(revertKeep ?? {}),
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetTransactions.id, before.id),
              eq(budgetTransactions.userId, before.userId),
            ),
          )
          .returning();
        if (!row) {
          throw new DomainError("RECONCILE_RESTORE_NOT_FOUND", {
            httpStatus: 404,
          });
        }
        collectOwned(row);
        const [revealed] = await revealBudgetTransactionRows([row]);
        updated.push(mapRow({ ...(revealed ?? row), date: String(row.date) }));
      }
    }

    for (const bucket of rollupBuckets.values()) {
      await rollupForTransaction(
        db,
        bucket.userId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }

    return updated;
  });
}
