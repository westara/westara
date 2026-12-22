import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { loadAccountLinkExtras } from "@/lib/captain/accounts/account-link-extras";
import {
  type AccountLinkedInventory,
  accountDeleteReassignCompatible,
  accountLinkedInventoryHasBookings,
  accountLinkedInventoryIsEmpty,
} from "@/lib/captain/accounts/accounts-linked-inventory-shared";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { revokeBankAisConnectionsForAccount } from "@/lib/captain/bank-ais/bank-ais-service";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  holdings,
  transactions,
} from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

export type DeleteAccountResult =
  | { ok: true }
  | {
      ok: false;
      reason: "not_found" | "has_data";
      inventory?: AccountLinkedInventory;
    };

export type DeleteAccountOptions = {
  deleteLinked?: boolean;
  reassignToAccountId?: string;
};

export async function deleteAccountSettings(
  actorUserId: string,
  accountId: string,
  options?: DeleteAccountOptions,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<DeleteAccountResult> {
  const deleteLinked = options?.deleteLinked === true;
  const reassignToAccountId = options?.reassignToAccountId?.trim() || null;
  if (deleteLinked && reassignToAccountId) {
    throw new DomainError("ACCOUNT_REASSIGN_CONFLICT", { httpStatus: 400 });
  }

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    return { ok: false as const, reason: "not_found" as const };
  }

  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    const [account] = await db
      .select({
        id: accounts.id,
        userId: accounts.userId,
        accountType: accounts.accountType,
        nativeCurrency: accounts.nativeCurrency,
        isPortemonnaie: accounts.isPortemonnaie,
      })
      .from(accounts)
      .where(
        and(
          eq(accounts.id, accountId),
          ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
        ),
      )
      .limit(1);

    if (!account) return { ok: false as const, reason: "not_found" as const };
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: account.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    const userId = account.userId;
    if (account.isPortemonnaie) {
      throw new DomainError("PORTEMONNAIE_KEEP", { httpStatus: 409 });
    }

    const inventory = await loadAccountLinkedInventory(db, [userId], accountId);
    const empty = accountLinkedInventoryIsEmpty(inventory);

    if (!empty && reassignToAccountId) {
      if (!accountLinkedInventoryHasBookings(inventory)) {
        throw new DomainError("ACCOUNT_REASSIGN_INCOMPATIBLE", {
          httpStatus: 409,
        });
      }
      await reassignAccountLinkedRecords(
        db,
        userId,
        account,
        reassignToAccountId,
      );
      return {
        ok: true as const,
        rowUserId: userId,
        reassigned: true as const,
      };
    }
    if (!empty && !deleteLinked) {
      return { ok: false as const, reason: "has_data" as const, inventory };
    }
    if (deleteLinked) {
      await deleteLinkedAccountRecords(db, userId, accountId);
    }

    await db
      .delete(accounts)
      .where(and(eq(accounts.id, accountId), eq(accounts.userId, userId)));

    return { ok: true as const, rowUserId: userId };
  });

  if (!result.ok) return result;

  if ("reassigned" in result && result.reassigned) {
    await revokeBankAisConnectionsForAccount(
      actorUserId,
      accountId,
      personFilter,
    ).catch(() => {});
    await withHouseholdLedgerWrite(scope, async (db) => {
      await deleteLinkedAccountRecords(db, result.rowUserId, accountId);
      await db
        .delete(accounts)
        .where(
          and(
            eq(accounts.id, accountId),
            eq(accounts.userId, result.rowUserId),
          ),
        );
    });
  }

  await recordStaffDomainMutation({
    actorUserId: scope.actorUserId,
    action: "data.account.delete",
    entityType: "account",
    entityId: accountId,
    metadata: {
      dataUserId: result.rowUserId,
      deleteLinked,
      reassignToAccountId,
    },
  });
  await revalidateFleetBridgeCachesAsync(result.rowUserId);
  return { ok: true as const };
}

async function loadAccountLinkedInventory(
  db: CaptainDb,
  userIds: readonly string[],
  accountId: string,
): Promise<AccountLinkedInventory> {
  const [counts] = await db
    .select({
      holdings: sql<number>`count(distinct ${holdings.id})::int`,
      activity: sql<number>`count(distinct ${transactions.id})::int`,
      closedPositionsLegacy: sql<number>`count(distinct ${closedPositionsLegacy.id})::int`,
    })
    .from(accounts)
    .leftJoin(holdings, eq(holdings.accountId, accounts.id))
    .leftJoin(transactions, eq(transactions.accountId, accounts.id))
    .leftJoin(
      closedPositionsLegacy,
      eq(closedPositionsLegacy.accountId, accounts.id),
    )
    .where(
      and(
        eq(accounts.id, accountId),
        ledgerUserIdPredicate(accounts.userId, userIds),
      ),
    )
    .groupBy(accounts.id);

  const extras = await loadAccountLinkExtras(db, userIds, [accountId]);
  const extra = extras.get(accountId);
  return {
    holdings: (counts?.holdings ?? 0) + (counts?.closedPositionsLegacy ?? 0),
    activity: counts?.activity ?? 0,
    actuals: extra?.actualsCount ?? 0,
    statements: extra?.statementCount ?? 0,
    bankLink: extra?.liveBookSources.ais ?? false,
    watchOnly: extra?.hasWatchOnly ?? false,
  };
}

async function reassignAccountLinkedRecords(
  db: CaptainDb,
  userId: string,
  source: {
    id: string;
    userId: string;
    accountType: string;
    nativeCurrency: string | null;
  },
  targetId: string,
): Promise<void> {
  if (targetId === source.id) {
    throw new DomainError("ACCOUNT_REASSIGN_INCOMPATIBLE", { httpStatus: 400 });
  }

  const [target] = await db
    .select({
      id: accounts.id,
      userId: accounts.userId,
      accountType: accounts.accountType,
      nativeCurrency: accounts.nativeCurrency,
      isActive: accounts.isActive,
    })
    .from(accounts)
    .where(and(eq(accounts.id, targetId), eq(accounts.userId, userId)))
    .limit(1);

  if (!target || target.isActive === false) {
    throw new DomainError("ACCOUNT_REASSIGN_NOT_FOUND", { httpStatus: 404 });
  }
  if (
    !accountDeleteReassignCompatible({
      sourceType: source.accountType,
      targetType: target.accountType,
      sourceCurrency: source.nativeCurrency,
      targetCurrency: target.nativeCurrency,
    })
  ) {
    throw new DomainError("ACCOUNT_REASSIGN_INCOMPATIBLE", { httpStatus: 409 });
  }

  await dropCollidingSourceOpenings(db, userId, source.id, targetId);
  await assertLogbookReassignHasNoCollision(db, userId, source.id, targetId);

  try {
    await db
      .update(budgetTransactions)
      .set({ accountId: targetId, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.userId, userId),
          eq(budgetTransactions.accountId, source.id),
        ),
      );
    await db
      .update(accountStatements)
      .set({ accountId: targetId })
      .where(
        and(
          eq(accountStatements.userId, userId),
          eq(accountStatements.accountId, source.id),
        ),
      );
    await db
      .update(transactions)
      .set({ accountId: targetId, updatedAt: new Date() })
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.accountId, source.id),
        ),
      );
    await db
      .update(closedPositionsLegacy)
      .set({ accountId: targetId })
      .where(
        and(
          eq(closedPositionsLegacy.userId, userId),
          eq(closedPositionsLegacy.accountId, source.id),
        ),
      );
    await db
      .update(dividendsLegacy)
      .set({ accountId: targetId })
      .where(
        and(
          eq(dividendsLegacy.userId, userId),
          eq(dividendsLegacy.accountId, source.id),
        ),
      );
  } catch (error) {
    if (isPostgresUniqueViolation(error)) {
      throw new DomainError("ACCOUNT_REASSIGN_COLLISION", { httpStatus: 409 });
    }
    throw error;
  }

  await rebuildAllHoldingsWithDb(db, userId);
}

async function dropCollidingSourceOpenings(
  db: CaptainDb,
  userId: string,
  sourceId: string,
  targetId: string,
): Promise<void> {
  const openings = await db
    .select({
      id: transactions.id,
      accountId: transactions.accountId,
      symbol: transactions.symbol,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.accountId, [sourceId, targetId]),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  const targetSymbols = new Set(
    openings
      .filter((row) => row.accountId === targetId)
      .map((row) => row.symbol.trim().toUpperCase()),
  );
  const dropIds = openings
    .filter(
      (row) =>
        row.accountId === sourceId &&
        targetSymbols.has(row.symbol.trim().toUpperCase()),
    )
    .map((row) => row.id);
  if (dropIds.length === 0) return;
  await db
    .delete(transactions)
    .where(
      and(eq(transactions.userId, userId), inArray(transactions.id, dropIds)),
    );
}

async function assertLogbookReassignHasNoCollision(
  db: CaptainDb,
  userId: string,
  sourceId: string,
  targetId: string,
): Promise<void> {
  const rows = await db
    .select({
      accountId: transactions.accountId,
      importHash: transactions.importHash,
      externalRef: transactions.externalRef,
    })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        inArray(transactions.accountId, [sourceId, targetId]),
      ),
    );
  const targetHashes = new Set(
    rows
      .filter((row) => row.accountId === targetId && row.importHash)
      .map((row) => row.importHash as string),
  );
  const targetRefs = new Set(
    rows
      .filter((row) => row.accountId === targetId && row.externalRef)
      .map((row) => row.externalRef as string),
  );
  const collides = rows.some(
    (row) =>
      row.accountId === sourceId &&
      ((row.importHash && targetHashes.has(row.importHash)) ||
        (row.externalRef && targetRefs.has(row.externalRef))),
  );
  if (collides) {
    throw new DomainError("ACCOUNT_REASSIGN_COLLISION", { httpStatus: 409 });
  }
}

async function deleteLinkedAccountRecords(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<void> {
  const actuals = await db
    .select({
      date: budgetTransactions.date,
      category: budgetTransactions.category,
      flow: budgetTransactions.flow,
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.accountId, accountId),
      ),
    );
  await db
    .delete(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, userId),
        eq(budgetTransactions.accountId, accountId),
      ),
    );
  const buckets = new Map<
    string,
    { date: string; category: string; flow: "income" | "expense" }
  >();
  for (const row of actuals) {
    const flow = row.flow === "income" ? "income" : "expense";
    const date = String(row.date);
    buckets.set(`${date}|${row.category}|${flow}`, {
      date,
      category: row.category,
      flow,
    });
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

  await db
    .delete(accountStatements)
    .where(
      and(
        eq(accountStatements.userId, userId),
        eq(accountStatements.accountId, accountId),
      ),
    );
  await db
    .delete(bankAisConnections)
    .where(
      and(
        eq(bankAisConnections.userId, userId),
        eq(bankAisConnections.accountId, accountId),
      ),
    );
}
