import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";
import { DomainError } from "@/lib/api/domain-error-shared";
import { lockAccountMergeTx } from "@/lib/captain/accounts/account-merge-lock";
import { resolveMergedAccountTargets } from "@/lib/captain/accounts/account-merge-redirect";
import { bankCsvImportHashRefusalKeys } from "@/lib/captain/ai/bank-csv-types-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  bankAisStoredHashSetHasCousin,
  isBankAisContentImportHash,
  isBankAisImportHash,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  loadAisIdentitySkipIndex,
  loadStoredImportHashesForSkip,
} from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup";
import {
  assertAccountMoveCurrencyMatches,
  rescopeImportKeysForAccountMove,
} from "@/lib/captain/budget/budget-account-move";
import {
  type BudgetAccountCashFlow,
  emptyBudgetAccountCashFlow,
  parseBudgetSpendAccountId,
} from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import {
  budgetActualsAisIdentityImportShouldSkip,
  budgetActualsAisImportPayeeText,
  budgetActualsSoftIdentityKey,
} from "@/lib/captain/budget/budget-actuals-identity-shared";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import {
  BUDGET_ACCOUNT_TRANSFER_STORED_CATEGORIES,
  budgetFlowForCategory,
  isAllowedBudgetCategory,
  normalizeBudgetCategory,
} from "@/lib/captain/budget/budget-categories-shared";
import { getBudgetCustomCategories } from "@/lib/captain/budget/budget-custom-categories";
import { applyBudgetRulesToCreateInput } from "@/lib/captain/budget/budget-rules";
import { attachBudgetSplitLegCounts } from "@/lib/captain/budget/budget-split-leg-counts";
import {
  budgetSplitPatchTouchesFrozenFields,
  budgetSplitRoleOf,
  budgetTransactionIsSplitIdentity,
  budgetTransactionIsSplitLeg,
} from "@/lib/captain/budget/budget-split-shared";
import {
  budgetTxNum,
  mapBudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  assertAccountFeedsActuals,
  normalizeCreateInput,
  requireBudgetTransactionAccountId,
  tenantAccountExists,
} from "@/lib/captain/budget/budget-transactions-normalize";
import { mapRevealedBudgetRows } from "@/lib/captain/budget/budget-transactions-read";
import {
  countsTowardRollupClause,
  excludePortfolioAccountActualsClause,
  inboxVisibleClause,
  monthBucketClause,
  rollupForTransaction,
  rollupForTransactionChange,
  yearBucketClause,
} from "@/lib/captain/budget/budget-transactions-rollup";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import {
  loadAccountBookHouseholdIdMap,
  sealBudgetBookFields,
} from "@/lib/captain/crypto/household-envelope";
import { budgetTransactions } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  assertLedgerWriteUserId,
  type HouseholdLedgerScope,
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
import { recordRealDataActivation } from "@/lib/onboarding/activation-analytics";
import type {
  BudgetTransactionCreateInput,
  BudgetTransactionPatchInput,
} from "@/lib/validations";

export { createBudgetTransactionsBulk } from "@/lib/captain/budget/budget-transactions-bulk";
export type { GetBudgetTransactionsFilters } from "@/lib/captain/budget/budget-transactions-read";
export {
  getBudgetTransactions,
  getBudgetTransactionsPage,
} from "@/lib/captain/budget/budget-transactions-read";
export {
  acceptBudgetReconcilePairs,
  checkBudgetConsistency,
  reconcileBudgetActualsForPeriod,
  restoreBudgetReconcilePairs,
} from "@/lib/captain/budget/budget-transactions-reconcile";
export {
  migrateLegacyBudgetActualsToTransactions,
  rebuildAllBudgetTransactionRollups,
  rollupForTransactionChange,
} from "@/lib/captain/budget/budget-transactions-rollup";

const num = budgetTxNum;
const mapRow = mapBudgetTransactionRow;

export async function getBudgetTransaction(
  actorUserId: string,
  id: string,
  filter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, filter);
  if (scope.filterUserIds.length === 0) return null;
  return withHouseholdLedgerDb(scope, async (db) => {
    const [row] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, id),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!row) return null;
    const [mapped] = await mapRevealedBudgetRows([
      { ...row, date: String(row.date) },
    ]);
    if (!mapped) return null;
    const [withCount] = await attachBudgetSplitLegCounts(
      db,
      scope.filterUserIds,
      [mapped],
    );
    return withCount ?? mapped;
  });
}

/**
 * Uncapped Rein/Raus for one cash/`other` host — Year-All KPIs must not
 * sum the 500-row inbox page.
 */
export async function getBudgetAccountCashFlow(
  actorUserId: string,
  filters: {
    year: number;
    month?: number;
    accountId: string;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetAccountCashFlow> {
  const accountId = parseBudgetSpendAccountId(filters.accountId);
  if (!accountId) return emptyBudgetAccountCashFlow();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return emptyBudgetAccountCashFlow();
  return withHouseholdLedgerDb(scope, async (db) => {
    const conditions = [
      ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
    ];
    if (filters.month != null) {
      conditions.push(monthBucketClause(filters.year, filters.month));
    } else {
      conditions.push(yearBucketClause(filters.year));
    }
    conditions.push(eq(budgetTransactions.accountId, accountId));
    conditions.push(countsTowardRollupClause());
    conditions.push(excludePortfolioAccountActualsClause());

    const rows = await db
      .select({
        flow: budgetTransactions.flow,
        total: sql<string>`coalesce(sum(abs(${budgetTransactions.amount})), 0)`,
      })
      .from(budgetTransactions)
      .where(and(...conditions))
      .groupBy(budgetTransactions.flow);

    let incomeActual = 0;
    let expenseActual = 0;
    for (const row of rows) {
      const total = budgetTxNum(row.total) ?? 0;
      if (row.flow === "income") incomeActual = total;
      else if (row.flow === "expense") expenseActual = total;
    }
    return {
      incomeActual,
      expenseActual,
      netActual: incomeActual - expenseActual,
    };
  });
}

/**
 * Inbox-visible Kontotransfer rows for a period. Year-All cannot count the
 * 500-row page — paired moves and older months sit past that cap.
 */
export async function countBudgetAccountTransferBookings(
  actorUserId: string,
  filters: {
    year: number;
    month?: number;
    accountId?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return 0;
  const accountId = parseBudgetSpendAccountId(filters.accountId);
  return withHouseholdLedgerDb(scope, async (db) => {
    const conditions = [
      ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
      inArray(budgetTransactions.category, [
        ...BUDGET_ACCOUNT_TRANSFER_STORED_CATEGORIES,
      ]),
      inboxVisibleClause(),
      excludePortfolioAccountActualsClause(),
    ];
    if (filters.month != null) {
      conditions.push(monthBucketClause(filters.year, filters.month));
    } else {
      conditions.push(yearBucketClause(filters.year));
    }
    if (accountId) {
      conditions.push(eq(budgetTransactions.accountId, accountId));
    }
    const [row] = await db
      .select({
        total: sql<string>`count(*)::int`,
      })
      .from(budgetTransactions)
      .where(and(...conditions));
    const count = Number(row?.total ?? 0);
    return Number.isFinite(count) ? count : 0;
  });
}

export async function createBudgetTransaction(
  actorUserId: string,
  input: BudgetTransactionCreateInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const actorId = scope.actorUserId;
  const custom = await getBudgetCustomCategories(userId);
  const result = await withHouseholdLedgerWrite(scope, (db) =>
    createBudgetTransactionInDb(db, scope, userId, actorId, custom, input),
  );

  await recordStaffDomainMutation({
    actorUserId: actorId,
    action: "data.budget_tx.create",
    entityType: "budget_transaction",
    entityId: result.id,
    metadata: {
      date: result.date,
      category: result.category,
      flow: result.flow,
      dataUserId: userId,
    },
  });
  return result;
}

/**
 * The create inside an existing transaction. Callers that must hold a lock
 * across this write and another (the Portemonnaie spend) join them here, so
 * the lock spans both.
 */
export async function createBudgetTransactionInDb(
  db: CaptainDb,
  scope: HouseholdLedgerScope,
  userId: string,
  actorId: string,
  custom: Awaited<ReturnType<typeof getBudgetCustomCategories>>,
  input: BudgetTransactionCreateInput,
): Promise<BudgetTransactionRow> {
  {
    await lockAccountMergeTx(db, userId);
    const target = input.accountId
      ? (await resolveMergedAccountTargets(db, userId, [input.accountId])).get(
          input.accountId,
        )
      : undefined;
    const ruled = await applyBudgetRulesToCreateInput(
      db,
      userId,
      target && target !== input.accountId
        ? { ...input, accountId: target }
        : input,
    );
    const normalized = normalizeCreateInput(ruled, custom);
    if (!(await tenantAccountExists(db, userId, normalized.accountId))) {
      throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    }
    await assertCashWalletWriteAllowed(db, {
      actorUserId: actorId,
      personFilter: scope.filter,
      memberUserIds: scope.memberUserIds,
      accountId: normalized.accountId,
    });
    await assertAccountFeedsActuals(db, userId, normalized.accountId);

    if (normalized.importHash) {
      const [dup] = await db
        .select({ id: budgetTransactions.id })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, userId),
            inArray(
              budgetTransactions.importHash,
              bankCsvImportHashRefusalKeys(normalized.importHash),
            ),
          ),
        )
        .limit(1);
      if (dup) throw new DomainError("DUPLICATE_IMPORT", { httpStatus: 409 });
      if (isBankAisImportHash(normalized.importHash)) {
        const stored = await loadStoredImportHashesForSkip(db, userId, [
          normalized.importHash,
        ]);
        if (
          bankAisStoredHashSetHasCousin(normalized.importHash, stored.keys())
        ) {
          throw new DomainError("DUPLICATE_IMPORT", { httpStatus: 409 });
        }
        if (!isBankAisContentImportHash(normalized.importHash)) {
          const ident = budgetActualsSoftIdentityKey({
            accountId: normalized.accountId,
            date: ruled.date,
            amount: Number(normalized.amount),
            flow: normalized.flow,
          });
          const identity = ident
            ? await loadAisIdentitySkipIndex(db, userId, [
                { accountId: normalized.accountId, date: ruled.date },
              ])
            : null;
          if (
            ident &&
            identity &&
            budgetActualsAisIdentityImportShouldSkip({
              incomingHash: normalized.importHash,
              incomingPayee: normalized.bankPayee ?? normalized.payee,
              matchPayee: budgetActualsAisImportPayeeText(normalized),
              incomingAccountId: normalized.accountId,
              existing: identity.rows.get(ident) ?? [],
              matchedInBatch: 0,
            })
          ) {
            throw new DomainError("DUPLICATE_IMPORT", { httpStatus: 409 });
          }
        }
      }
    }

    const householdId =
      (await loadAccountBookHouseholdIdMap([normalized.accountId])).get(
        normalized.accountId,
      ) ?? null;
    const sealed = await sealBudgetBookFields(householdId, {
      payee: normalized.payee,
      bankPayee: normalized.bankPayee,
      notes: normalized.notes,
    });
    const [row] = await db
      .insert(budgetTransactions)
      .values({
        userId,
        date: ruled.date,
        payee: sealed.payee ?? normalized.payee,
        bankPayee: sealed.bankPayee,
        amount: String(normalized.amount),
        flow: normalized.flow,
        category: normalized.category,
        notes: sealed.notes,
        accountId: normalized.accountId,
        statementId: normalized.statementId,
        importHash: normalized.importHash,
        importNote: normalized.importNote,
        cleared: normalized.cleared,
      })
      .returning();

    if (!row) throw new Error("INSERT_FAILED");

    await rollupForTransaction(
      db,
      userId,
      ruled.date,
      normalized.category,
      normalized.flow,
    );

    const mapped = mapRow({
      ...row,
      date: String(row.date),
      payee: normalized.payee,
      bankPayee: normalized.bankPayee,
      notes: normalized.notes,
    });
    void recordRealDataActivation(actorId, "budget_actual");
    await assertDesignatedPortemonnaieNonNegative(db, userId, [
      normalized.accountId,
    ]);
    return mapped;
  }
}

export async function updateBudgetTransaction(
  actorUserId: string,
  id: string,
  patch: BudgetTransactionPatchInput,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  let rowOwnerId: string | null = null;
  const mapped = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, id),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!existing) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: existing.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    await assertCashWalletWriteAllowed(db, {
      actorUserId: scope.actorUserId,
      personFilter: scope.filter,
      memberUserIds: scope.memberUserIds,
      accountId: existing.accountId,
    });
    const userId = existing.userId;
    rowOwnerId = userId;
    if (
      budgetSplitPatchTouchesFrozenFields({
        splitRole: budgetSplitRoleOf(existing.splitRole),
        patch,
      })
    ) {
      throw new DomainError("SPLIT_FROZEN", { httpStatus: 409 });
    }
    const custom = await getBudgetCustomCategories(userId);

    const flow =
      patch.flow ??
      (patch.category != null
        ? budgetFlowForCategory(patch.category)
        : existing.flow === "income"
          ? "income"
          : "expense");
    const category =
      patch.category != null
        ? normalizeBudgetCategory(patch.category, flow)
        : existing.category;
    if (
      patch.category != null &&
      !isAllowedBudgetCategory(category, flow, custom)
    ) {
      throw new DomainError("INVALID_CATEGORY");
    }

    let amount = num(existing.amount) ?? 0;
    if (patch.amount != null) {
      amount = Math.abs(patch.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new DomainError("INVALID_AMOUNT");
      }
    }

    if (patch.accountId !== undefined) {
      const accountId = requireBudgetTransactionAccountId(patch.accountId);
      if (!(await tenantAccountExists(db, userId, accountId))) {
        throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
      }
      await assertCashWalletWriteAllowed(db, {
        actorUserId: scope.actorUserId,
        personFilter: scope.filter,
        memberUserIds: scope.memberUserIds,
        accountId,
      });
      await assertAccountFeedsActuals(db, userId, accountId);
    }
    // Konto change: same rules as the bulk move (currency, import keys).
    const movedToAccountId =
      patch.accountId !== undefined &&
      requireBudgetTransactionAccountId(patch.accountId) !== existing.accountId
        ? requireBudgetTransactionAccountId(patch.accountId)
        : null;
    let movedKeys: {
      importHash: string | null;
      linkedImportHash: string | null;
    } | null = null;
    if (movedToAccountId) {
      await assertAccountMoveCurrencyMatches(db, {
        userId,
        targetAccountId: movedToAccountId,
        sourceAccountIds: [existing.accountId],
      });
      movedKeys = await rescopeImportKeysForAccountMove(
        db,
        {
          id: existing.id,
          userId,
          accountId: existing.accountId,
          importHash: existing.importHash,
          linkedImportHash: existing.linkedImportHash,
          splitRole: existing.splitRole,
        },
        movedToAccountId,
      );
    }

    const accountIdForSeal = patch.accountId ?? existing.accountId;
    const householdId = accountIdForSeal
      ? ((await loadAccountBookHouseholdIdMap([accountIdForSeal])).get(
          accountIdForSeal,
        ) ?? null)
      : null;
    const payeePlain =
      patch.payee != null ? patch.payee.trim().slice(0, 256) : undefined;
    const notesPlain =
      patch.notes !== undefined
        ? (patch.notes?.trim().slice(0, 500) ?? null)
        : undefined;
    const sealed = await sealBudgetBookFields(householdId, {
      ...(payeePlain != null ? { payee: payeePlain } : {}),
      ...(notesPlain !== undefined ? { notes: notesPlain } : {}),
    });

    const [row] = await db
      .update(budgetTransactions)
      .set({
        ...(patch.date != null ? { date: patch.date } : {}),
        ...(payeePlain != null ? { payee: sealed.payee ?? payeePlain } : {}),
        ...(patch.amount != null ? { amount: String(amount) } : {}),
        ...(patch.flow != null ? { flow: patch.flow } : {}),
        ...(patch.category != null ? { category, flow } : {}),
        ...(notesPlain !== undefined ? { notes: sealed.notes } : {}),
        ...(patch.accountId !== undefined
          ? { accountId: patch.accountId }
          : {}),
        ...(movedKeys
          ? {
              importHash: movedKeys.importHash,
              linkedImportHash: movedKeys.linkedImportHash,
            }
          : {}),
        ...(patch.importNote !== undefined
          ? { importNote: patch.importNote?.trim().slice(0, 500) ?? null }
          : {}),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(budgetTransactions.id, id),
          eq(budgetTransactions.userId, userId),
        ),
      )
      .returning();

    if (!row) return null;

    await rollupForTransactionChange(
      db,
      userId,
      {
        date: String(existing.date),
        category: existing.category,
        flow: existing.flow,
      },
      {
        date: String(row.date),
        category: row.category,
        flow: row.flow,
      },
    );

    const [revealed] = await mapRevealedBudgetRows([
      { ...row, date: String(row.date) },
    ]);
    await assertDesignatedPortemonnaieNonNegative(db, userId, [
      existing.accountId,
      row.accountId,
    ]);
    return revealed
      ? {
          ...revealed,
          payee: payeePlain ?? revealed.payee,
          notes: notesPlain !== undefined ? notesPlain : revealed.notes,
        }
      : null;
  });

  if (mapped) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_tx.update",
      entityType: "budget_transaction",
      entityId: mapped.id,
      metadata: {
        date: mapped.date,
        category: mapped.category,
        flow: mapped.flow,
        dataUserId: rowOwnerId,
      },
    });
  }
  return mapped;
}

export async function deleteBudgetTransaction(
  actorUserId: string,
  id: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BudgetTransactionRow | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  let rowOwnerId: string | null = null;
  const mapped = await withHouseholdLedgerWrite(scope, async (db) => {
    const [existing] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, id),
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!existing) return null;
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: existing.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    await assertCashWalletWriteAllowed(db, {
      actorUserId: scope.actorUserId,
      personFilter: scope.filter,
      memberUserIds: scope.memberUserIds,
      accountId: existing.accountId,
    });
    const userId = existing.userId;
    rowOwnerId = userId;
    if (
      budgetTransactionIsSplitLeg({
        splitRole: budgetSplitRoleOf(existing.splitRole),
      })
    ) {
      throw new DomainError("SPLIT_LEG_DELETE", { httpStatus: 409 });
    }

    const splitLegs = budgetTransactionIsSplitIdentity({
      splitRole: budgetSplitRoleOf(existing.splitRole),
    })
      ? await db
          .select({
            date: budgetTransactions.date,
            category: budgetTransactions.category,
            flow: budgetTransactions.flow,
          })
          .from(budgetTransactions)
          .where(
            and(
              eq(budgetTransactions.userId, userId),
              eq(budgetTransactions.splitParentId, id),
            ),
          )
      : [];

    await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, id),
          eq(budgetTransactions.userId, userId),
        ),
      );

    const rollupFlow = existing.flow === "income" ? "income" : "expense";
    await rollupForTransaction(
      db,
      userId,
      String(existing.date),
      existing.category,
      rollupFlow,
    );
    for (const leg of splitLegs) {
      await rollupForTransaction(
        db,
        userId,
        String(leg.date),
        leg.category,
        leg.flow === "income" ? "income" : "expense",
      );
    }

    const [mappedRow] = await mapRevealedBudgetRows([
      { ...existing, date: String(existing.date) },
    ]);
    await assertDesignatedPortemonnaieNonNegative(db, userId, [
      existing.accountId,
    ]);
    return mappedRow ?? null;
  });

  if (mapped) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_tx.delete",
      entityType: "budget_transaction",
      entityId: mapped.id,
      metadata: {
        date: mapped.date,
        category: mapped.category,
        flow: mapped.flow,
        dataUserId: rowOwnerId,
      },
    });
  }
  return mapped;
}

export async function deleteBudgetTransactionsByIds(
  actorUserId: string,
  ids: string[],
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<number> {
  if (ids.length === 0) return 0;
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return 0;
  const deletedCount = await withHouseholdLedgerWrite(scope, async (db) => {
    const candidates = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          inArray(budgetTransactions.id, ids),
        ),
      );
    const rows = candidates.filter((row) =>
      canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: row.userId,
        filter: scope.filter,
      }),
    );

    if (rows.length === 0) return 0;

    const writable = rows.filter(
      (row) =>
        !budgetTransactionIsSplitLeg({
          splitRole: budgetSplitRoleOf(row.splitRole),
        }),
    );
    if (writable.length === 0) return 0;

    const walletAccountIds = [
      ...new Set(
        writable
          .map((row) => row.accountId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    for (const accountId of walletAccountIds) {
      await assertCashWalletWriteAllowed(db, {
        actorUserId: scope.actorUserId,
        personFilter: scope.filter,
        memberUserIds: scope.memberUserIds,
        accountId,
      });
    }

    const identityIds = writable
      .filter((row) =>
        budgetTransactionIsSplitIdentity({
          splitRole: budgetSplitRoleOf(row.splitRole),
        }),
      )
      .map((row) => row.id);
    const cascadedLegs =
      identityIds.length === 0
        ? []
        : await db
            .select({
              userId: budgetTransactions.userId,
              date: budgetTransactions.date,
              category: budgetTransactions.category,
              flow: budgetTransactions.flow,
            })
            .from(budgetTransactions)
            .where(
              and(
                inArray(budgetTransactions.splitParentId, identityIds),
                ledgerUserIdPredicate(
                  budgetTransactions.userId,
                  writable.map((row) => row.userId),
                ),
              ),
            );

    await db.delete(budgetTransactions).where(
      and(
        ledgerUserIdPredicate(
          budgetTransactions.userId,
          writable.map((row) => row.userId),
        ),
        inArray(
          budgetTransactions.id,
          writable.map((row) => row.id),
        ),
      ),
    );

    const buckets = new Map<
      string,
      {
        userId: string;
        date: string;
        category: string;
        flow: "income" | "expense";
      }
    >();
    for (const row of [...writable, ...cascadedLegs]) {
      const flow = row.flow === "income" ? "income" : "expense";
      const key = `${row.userId}|${String(row.date)}|${row.category}|${flow}`;
      buckets.set(key, {
        userId: row.userId,
        date: String(row.date),
        category: row.category,
        flow,
      });
    }
    for (const bucket of buckets.values()) {
      await rollupForTransaction(
        db,
        bucket.userId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }

    const floorByUser = new Map<string, string[]>();
    for (const row of writable) {
      if (!row.accountId) continue;
      const list = floorByUser.get(row.userId) ?? [];
      list.push(row.accountId);
      floorByUser.set(row.userId, list);
    }
    for (const [ownerId, accountIds] of floorByUser) {
      await assertDesignatedPortemonnaieNonNegative(db, ownerId, accountIds);
    }

    return writable.length;
  });

  if (deletedCount > 0) {
    await recordStaffDomainMutation({
      actorUserId,
      action: "data.budget_tx.bulk_delete",
      entityType: "budget_transaction",
      metadata: {
        deletedCount,
        dataUserId: scope.writeUserId,
      },
    });
  }
  return deletedCount;
}
