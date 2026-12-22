import "server-only";

import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { accountTypeFeedsActuals } from "@/lib/captain/accounts/logbook-defaults-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import {
  assertAccountMoveCurrencyMatches,
  assertAccountMoveSplitFree,
  rescopeImportKeysForAccountMove,
} from "@/lib/captain/budget/budget-account-move";
import { BUDGET_BULK_MOVE_MAX } from "@/lib/captain/budget/budget-bulk-move-shared";
import { assertDesignatedPortemonnaieNonNegative } from "@/lib/captain/budget/budget-cash-floor";
import { assertCashWalletWriteAllowed } from "@/lib/captain/budget/budget-cash-wallet";
import {
  type BudgetDuplicateListItem,
  type BudgetDuplicateListPair,
  findBudgetDuplicatePairs,
} from "@/lib/captain/budget/budget-duplicate-finder-shared";
import { hasBudgetTransactionAccountId } from "@/lib/captain/budget/budget-transaction-account-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions-read";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import type { CaptainDb } from "@/lib/db";
import { accounts, budgetTransactions } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export async function listBudgetDuplicatePairs(
  actorUserId: string,
  range: { from: string; toExclusive: string; accountId?: string | null },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ pairs: BudgetDuplicateListPair[]; scanned: number }> {
  const listedRows = await getBudgetTransactions(
    actorUserId,
    { from: range.from, toExclusive: range.toExclusive },
    personFilter,
  );
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const [listed, links] =
    scope.filterUserIds.length === 0
      ? [[], []]
      : await withHouseholdLedgerDb(scope, async (db) =>
          Promise.all([
            db
              .select({
                id: accounts.id,
                name: accounts.name,
                iban: accounts.iban,
                ibanLast4: accounts.ibanLast4,
              })
              .from(accounts)
              .where(
                ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
              ),
            // F7b: the finder must see which slot rows stand for a bank line.
            db
              .select({
                id: budgetTransactions.id,
                linkedImportHash: budgetTransactions.linkedImportHash,
              })
              .from(budgetTransactions)
              .where(
                and(
                  ledgerUserIdPredicate(
                    budgetTransactions.userId,
                    scope.filterUserIds,
                  ),
                  isNotNull(budgetTransactions.linkedImportHash),
                  gte(budgetTransactions.date, range.from),
                  lt(budgetTransactions.date, range.toExclusive),
                ),
              ),
          ]),
        );
  const linkById = new Map(
    links.map((row) => [row.id, row.linkedImportHash] as const),
  );
  const rows: BudgetTransactionRow[] = listedRows.map((row) => ({
    ...row,
    linkedImportHash: linkById.get(row.id) ?? row.linkedImportHash ?? null,
  }));

  const accountById = new Map(listed.map((row) => [row.id, row]));
  const pairs = findBudgetDuplicatePairs(rows, { accounts: listed });

  const accountFilter = range.accountId?.trim() || "";
  const filtered = accountFilter
    ? pairs.filter(
        (pair) =>
          pair.keep.accountId === accountFilter ||
          pair.drop.accountId === accountFilter,
      )
    : pairs;

  const toItem = (row: BudgetTransactionRow): BudgetDuplicateListItem => {
    const account = row.accountId ? accountById.get(row.accountId) : null;
    return {
      id: row.id,
      date: row.date,
      amount: row.amount,
      flow: row.flow,
      payee: row.payee,
      category: row.category,
      accountId: row.accountId,
      accountName: account?.name ?? null,
      importNote: row.importNote,
      importHash: row.importHash,
      createdAt: row.createdAt,
    };
  };

  return {
    scanned: rows.length,
    pairs: filtered.map((pair) => ({
      kind: pair.kind,
      ownerKnown: pair.ownerKnown,
      score: pair.score,
      keepId: pair.keepId,
      dropId: pair.dropId,
      left: toItem(pair.keep),
      right: toItem(pair.drop),
    })),
  };
}

/**
 * Re-home Actuals onto another household cash account and rewrite the
 * bankcsv ref key so the unique (user, import_hash) index stays valid.
 * All or nothing: a rewritten hash that already exists, a split row, a row
 * the actor may not write, or a Konto in another currency refuses the whole
 * request and nothing is written.
 */
export async function moveBudgetTransactionsToAccount(
  actorUserId: string,
  ids: string[],
  accountId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ moved: number }> {
  const requested = [...new Set(ids)];
  if (requested.length === 0) return { moved: 0 };
  if (requested.length > BUDGET_BULK_MOVE_MAX) {
    throw new DomainError("MOVE_TOO_MANY", { httpStatus: 400 });
  }
  if (!hasBudgetTransactionAccountId(accountId)) {
    throw new DomainError("ACCOUNT_REQUIRED");
  }
  const targetId = accountId.trim();
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    throw new DomainError("MOVE_ROWS_NOT_WRITABLE", {
      httpStatus: 409,
      details: { count: String(requested.length) },
    });
  }

  const moved = await withHouseholdLedgerWrite(scope, async (db: CaptainDb) => {
    const [account] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
        isActive: accounts.isActive,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, targetId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);
    if (!account?.isActive || !accountTypeFeedsActuals(account.accountType)) {
      throw new DomainError("ACCOUNT_NOT_FOUND", { httpStatus: 404 });
    }

    const candidates = await db
      .select({
        id: budgetTransactions.id,
        userId: budgetTransactions.userId,
        accountId: budgetTransactions.accountId,
        importHash: budgetTransactions.importHash,
        linkedImportHash: budgetTransactions.linkedImportHash,
        splitRole: budgetTransactions.splitRole,
      })
      .from(budgetTransactions)
      .where(
        and(
          ledgerUserIdPredicate(budgetTransactions.userId, scope.filterUserIds),
          inArray(budgetTransactions.id, requested),
        ),
      );
    const rows = candidates.filter(
      (row) =>
        // A Konto belongs to one member: rows of another member never move onto it.
        row.userId === account.userId &&
        canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId,
          filter: scope.filter,
        }),
    );
    const refused = requested.length - rows.length;
    if (refused > 0) {
      throw new DomainError("MOVE_ROWS_NOT_WRITABLE", {
        httpStatus: 409,
        details: { count: String(refused) },
      });
    }
    assertAccountMoveSplitFree(rows);

    const walletGate = {
      actorUserId: scope.actorUserId,
      personFilter: scope.filter,
      memberUserIds: scope.memberUserIds,
    };
    await assertCashWalletWriteAllowed(db, {
      ...walletGate,
      accountId: targetId,
    });
    const sourceAccountIds = new Set<string>();
    for (const row of rows) {
      if (row.accountId) sourceAccountIds.add(row.accountId);
    }
    for (const sourceId of sourceAccountIds) {
      if (sourceId === targetId) continue;
      await assertCashWalletWriteAllowed(db, {
        ...walletGate,
        accountId: sourceId,
      });
    }
    await assertAccountMoveCurrencyMatches(db, {
      userId: account.userId,
      targetAccountId: targetId,
      sourceAccountIds: [...sourceAccountIds],
    });

    const touchedAccountIds = new Set<string>([targetId]);
    for (const row of rows) {
      if (row.accountId) touchedAccountIds.add(row.accountId);
      if (row.accountId === targetId) continue;
      const keys = await rescopeImportKeysForAccountMove(db, row, targetId);
      await db
        .update(budgetTransactions)
        .set({
          accountId: targetId,
          importHash: keys.importHash,
          linkedImportHash: keys.linkedImportHash,
          updatedAt: sql`now()`,
        })
        .where(
          and(
            eq(budgetTransactions.id, row.id),
            eq(budgetTransactions.userId, row.userId),
          ),
        );
    }

    await assertDesignatedPortemonnaieNonNegative(db, account.userId, [
      ...touchedAccountIds,
    ]);
    return rows.filter((row) => row.accountId !== targetId).length;
  });

  await recordStaffDomainMutation({
    actorUserId,
    action: "data.budget_tx.bulk_update",
    entityType: "budget_transaction",
    metadata: { moved, accountId: targetId, count: requested.length },
  });
  return { moved };
}
