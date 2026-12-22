import "server-only";

import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import {
  bucketsFor,
  type CarriedField,
  type DroppedStored,
  type RepointedRefs,
  type StoredBooking,
} from "@/lib/captain/accounts/account-merge-model";
import type {
  AccountMergePlan,
  AccountMergeResolution,
} from "@/lib/captain/accounts/account-merge-shared";
import { rewriteLinkedImportHashForAccount } from "@/lib/captain/budget/budget-import-slot-link";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import {
  rebuildAllHoldingsWithDb,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import type { CaptainDb } from "@/lib/db";
import {
  accountStatements,
  accounts,
  bankAisConnections,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  closedPositionsLegacy,
  dividendsLegacy,
  holdings,
  householdContracts,
  transactions,
} from "@/lib/db/domain-schema";

export async function applyPlanInTx(
  db: CaptainDb,
  actorUserId: string,
  keepAccountId: string,
  dropAccountId: string,
  plan: AccountMergePlan,
  stored: readonly StoredBooking[],
  resolutions: Readonly<Record<string, AccountMergeResolution>>,
): Promise<{
  dropped: DroppedStored[];
  carried: CarriedField[];
  refs: RepointedRefs;
  movedIds: string[];
}> {
  const byId = new Map(stored.map((row) => [row.id, row]));
  const dropIds = new Set<string>();
  const movedIds = new Set<string>();
  const carried: CarriedField[] = [];
  const transferPairs: { id: string; transferPairId: string | null }[] = [];

  for (const pair of plan.pairs) {
    const survivor = byId.get(pair.survivorId);
    const loser = byId.get(pair.loserId);
    if (!survivor || !loser) continue;
    const receiptRows = await db
      .select({
        id: budgetReceiptMatches.id,
        identityId: budgetReceiptMatches.identityId,
      })
      .from(budgetReceiptMatches)
      .where(
        and(
          eq(budgetReceiptMatches.userId, actorUserId),
          eq(budgetReceiptMatches.identityId, loser.id),
        ),
      );
    const legRows = stored.filter((row) => row.splitParentId === loser.id);
    carried.push({
      id: survivor.id,
      category: survivor.category,
      notes: survivor.notes,
      contractId: survivor.contractId,
      accountId: survivor.accountId,
      receipts: receiptRows,
      legs: legRows.map((row) => ({
        id: row.id,
        splitParentId: row.splitParentId,
        accountId: row.accountId,
      })),
    });
    if (pair.carry.category || pair.carry.notes || pair.carry.contractId) {
      await db
        .update(budgetTransactions)
        .set({
          category: pair.carry.category ?? survivor.category,
          // Carry decides from plaintext. The column stays the sealed loser notes.
          notes: pair.carry.notes ? loser.notes : survivor.notes,
          contractId: pair.carry.contractId ?? survivor.contractId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.userId, actorUserId),
            eq(budgetTransactions.id, survivor.id),
          ),
        );
    }
    if (receiptRows.length > 0) {
      const survivorHashes = await db
        .select({ sourceHash: budgetReceiptMatches.sourceHash })
        .from(budgetReceiptMatches)
        .where(
          and(
            eq(budgetReceiptMatches.userId, actorUserId),
            eq(budgetReceiptMatches.identityId, survivor.id),
          ),
        );
      const taken = new Set(survivorHashes.map((row) => row.sourceHash));
      for (const receipt of receiptRows) {
        const full = await db
          .select({ sourceHash: budgetReceiptMatches.sourceHash })
          .from(budgetReceiptMatches)
          .where(eq(budgetReceiptMatches.id, receipt.id))
          .limit(1);
        const sourceHash = full[0]?.sourceHash;
        if (sourceHash && taken.has(sourceHash)) {
          await db
            .delete(budgetReceiptMatches)
            .where(
              and(
                eq(budgetReceiptMatches.userId, actorUserId),
                eq(budgetReceiptMatches.id, receipt.id),
              ),
            );
          continue;
        }
        await db
          .update(budgetReceiptMatches)
          .set({ identityId: survivor.id })
          .where(
            and(
              eq(budgetReceiptMatches.userId, actorUserId),
              eq(budgetReceiptMatches.id, receipt.id),
            ),
          );
      }
    }
    for (const leg of legRows) {
      await db
        .update(budgetTransactions)
        .set({
          splitParentId: survivor.id,
          accountId: keepAccountId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.userId, actorUserId),
            eq(budgetTransactions.id, leg.id),
          ),
        );
      if (leg.accountId === dropAccountId) movedIds.add(leg.id);
    }
    const pointed = await db
      .select({
        id: budgetTransactions.id,
        transferPairId: budgetTransactions.transferPairId,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, actorUserId),
          eq(budgetTransactions.transferPairId, loser.id),
        ),
      );
    for (const row of pointed) transferPairs.push(row);
    if (pointed.length > 0) {
      await db
        .update(budgetTransactions)
        .set({ transferPairId: survivor.id, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.userId, actorUserId),
            eq(budgetTransactions.transferPairId, loser.id),
          ),
        );
    }
    if (survivor.accountId === dropAccountId) {
      await db
        .update(budgetTransactions)
        .set({ accountId: keepAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.userId, actorUserId),
            eq(budgetTransactions.id, survivor.id),
          ),
        );
      movedIds.add(survivor.id);
    }
    dropIds.add(loser.id);
  }

  for (const group of plan.ambiguous) {
    for (const id of group.rowIds) {
      const row = byId.get(id);
      if (!row || row.accountId !== dropAccountId) continue;
      const choice = resolutions[id];
      if (choice === "keep_both") movedIds.add(id);
      if (choice === "drop_incoming") dropIds.add(id);
    }
  }
  for (const id of plan.moves) {
    if (!dropIds.has(id)) movedIds.add(id);
  }
  if (movedIds.size > 0) {
    await db
      .update(budgetTransactions)
      .set({ accountId: keepAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.userId, actorUserId),
          inArray(budgetTransactions.id, [...movedIds]),
        ),
      );
    // F7b (#370 S2-2): links name the dropped account; rescope them.
    const linkedMoved = await db
      .select({
        id: budgetTransactions.id,
        linkedImportHash: budgetTransactions.linkedImportHash,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, actorUserId),
          inArray(budgetTransactions.id, [...movedIds]),
          isNotNull(budgetTransactions.linkedImportHash),
        ),
      );
    for (const row of linkedMoved) {
      const next = await rewriteLinkedImportHashForAccount(db, {
        userId: actorUserId,
        rowId: row.id,
        linkedImportHash: row.linkedImportHash,
        fromAccountId: dropAccountId,
        toAccountId: keepAccountId,
      });
      if (next === row.linkedImportHash) continue;
      await db
        .update(budgetTransactions)
        .set({ linkedImportHash: next })
        .where(
          and(
            eq(budgetTransactions.userId, actorUserId),
            eq(budgetTransactions.id, row.id),
          ),
        );
    }
  }

  const dropped: DroppedStored[] = [];
  for (const id of dropIds) {
    const row = byId.get(id);
    if (!row) continue;
    const tombstoneId = row.importHash?.trim() ? crypto.randomUUID() : null;
    dropped.push({ booking: row, tombstoneId });
  }
  if (dropIds.size > 0) {
    await db
      .delete(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, actorUserId),
          inArray(budgetTransactions.id, [...dropIds]),
        ),
      );
  }
  for (const item of dropped) {
    if (!item.tombstoneId || !item.booking.importHash) continue;
    await db.insert(budgetTransactions).values({
      id: item.tombstoneId,
      userId: actorUserId,
      accountId: keepAccountId,
      date: item.booking.date,
      payee: "",
      amount: "0.00",
      flow: "expense",
      category: "Other",
      importHash: item.booking.importHash,
      cleared: true,
    });
  }

  const statementIds = (
    await db
      .select({ id: accountStatements.id })
      .from(accountStatements)
      .where(
        and(
          eq(accountStatements.userId, actorUserId),
          eq(accountStatements.accountId, dropAccountId),
        ),
      )
  ).map((row) => row.id);
  if (statementIds.length > 0) {
    await db
      .update(accountStatements)
      .set({ accountId: keepAccountId })
      .where(
        and(
          eq(accountStatements.userId, actorUserId),
          inArray(accountStatements.id, statementIds),
        ),
      );
  }

  const ruleIds = (
    await db
      .select({ id: budgetRules.id })
      .from(budgetRules)
      .where(
        and(
          eq(budgetRules.userId, actorUserId),
          eq(budgetRules.destinationAccountId, dropAccountId),
        ),
      )
  ).map((row) => row.id);
  if (ruleIds.length > 0) {
    await db
      .update(budgetRules)
      .set({ destinationAccountId: keepAccountId })
      .where(
        and(
          eq(budgetRules.userId, actorUserId),
          inArray(budgetRules.id, ruleIds),
        ),
      );
  }

  const contractIds = (
    await db
      .select({ id: householdContracts.id })
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.userId, actorUserId),
          eq(householdContracts.paymentAccountId, dropAccountId),
        ),
      )
  ).map((row) => row.id);
  if (contractIds.length > 0) {
    await db
      .update(householdContracts)
      .set({ paymentAccountId: keepAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(householdContracts.userId, actorUserId),
          inArray(householdContracts.id, contractIds),
        ),
      );
  }
  const contractLoanIds = (
    await db
      .select({ id: householdContracts.id })
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.userId, actorUserId),
          eq(householdContracts.linkedLoanAccountId, dropAccountId),
        ),
      )
  ).map((row) => row.id);
  if (contractLoanIds.length > 0) {
    await db
      .update(householdContracts)
      .set({ linkedLoanAccountId: keepAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(householdContracts.userId, actorUserId),
          inArray(householdContracts.id, contractLoanIds),
        ),
      );
  }
  const linkedLoanIds = (
    await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, actorUserId),
          eq(accounts.linkedLoanAccountId, dropAccountId),
        ),
      )
  ).map((row) => row.id);
  if (linkedLoanIds.length > 0) {
    await db
      .update(accounts)
      .set({ linkedLoanAccountId: keepAccountId, updatedAt: new Date() })
      .where(
        and(
          eq(accounts.userId, actorUserId),
          inArray(accounts.id, linkedLoanIds),
        ),
      );
  }

  const connectionRows = await db
    .select({
      id: bankAisConnections.id,
      accountId: bankAisConnections.accountId,
      status: bankAisConnections.status,
    })
    .from(bankAisConnections)
    .where(
      and(
        eq(bankAisConnections.userId, actorUserId),
        inArray(bankAisConnections.accountId, [keepAccountId, dropAccountId]),
      ),
    );
  const surviving =
    connectionRows.find(
      (row) =>
        row.accountId === plan.balanceSource?.accountId &&
        row.status === "linked",
    ) ??
    connectionRows.find(
      (row) => row.accountId === dropAccountId && row.status === "linked",
    ) ??
    connectionRows.find(
      (row) => row.accountId === keepAccountId && row.status === "linked",
    ) ??
    null;
  for (const row of connectionRows) {
    const nextStatus =
      row.id === surviving?.id
        ? row.status
        : row.status === "linked" ||
            row.status === "pending" ||
            row.status === "error"
          ? "revoked"
          : row.status;
    if (row.accountId === dropAccountId || nextStatus !== row.status) {
      await db
        .update(bankAisConnections)
        .set({
          accountId: keepAccountId,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(bankAisConnections.userId, actorUserId),
            eq(bankAisConnections.id, row.id),
          ),
        );
    }
  }

  const keepEur = await loadEurOpening(db, actorUserId, keepAccountId);
  const dropEur = await loadEurOpening(db, actorUserId, dropAccountId);
  const legacy = await shiftLegacy(
    db,
    actorUserId,
    keepAccountId,
    dropAccountId,
  );
  const opening = await preferLiveOpening(
    db,
    actorUserId,
    keepAccountId,
    plan,
    { keepEur, dropEur, legacy },
  );

  const touched = stored.filter(
    (row) =>
      dropIds.has(row.id) ||
      movedIds.has(row.id) ||
      carried.some((item) => item.id === row.id),
  );
  const buckets = bucketsFor(touched);
  for (const item of carried) {
    if (!item) continue;
    const current = byId.get(item.id);
    if (!current) continue;
    buckets.set(
      `${current.date}|${item.category}|${current.flow === "income" ? "income" : "expense"}`,
      {
        date: current.date,
        category: item.category,
        flow: current.flow === "income" ? "income" : "expense",
      },
    );
  }
  for (const pair of plan.pairs) {
    if (!pair.carry.category) continue;
    const current = byId.get(pair.survivorId);
    if (!current) continue;
    const flow = current.flow === "income" ? "income" : "expense";
    buckets.set(`${current.date}|${pair.carry.category}|${flow}`, {
      date: current.date,
      category: pair.carry.category,
      flow,
    });
  }
  for (const bucket of buckets.values()) {
    await rollupForTransaction(
      db,
      actorUserId,
      bucket.date,
      bucket.category,
      bucket.flow,
    );
  }
  await rebuildAllHoldingsWithDb(db, actorUserId);
  await db
    .update(accounts)
    .set({ isActive: false, updatedAt: new Date() })
    .where(
      and(eq(accounts.userId, actorUserId), eq(accounts.id, dropAccountId)),
    );
  await syncAccountConnectionStatusFromLiveSources(
    db,
    actorUserId,
    keepAccountId,
  );
  await syncAccountConnectionStatusFromLiveSources(
    db,
    actorUserId,
    dropAccountId,
  );

  return {
    dropped,
    carried,
    movedIds: [...movedIds],
    refs: {
      statements: statementIds,
      rules: ruleIds,
      contracts: contractIds,
      contractLoans: contractLoanIds,
      linkedLoans: linkedLoanIds,
      connections: connectionRows,
      survivingConnectionId: surviving?.id ?? null,
      transferPairs,
      openingBefore: opening.before,
      openingCreatedIds: opening.createdIds,
      ...legacy,
    },
  };
}

async function shiftLegacy(
  db: CaptainDb,
  userId: string,
  keepId: string,
  dropId: string,
): Promise<
  Pick<
    RepointedRefs,
    | "transactions"
    | "transactionsDeleted"
    | "closedPositions"
    | "dividends"
    | "holdings"
    | "holdingsDeleted"
  >
> {
  const dropTx = await db
    .select()
    .from(transactions)
    .where(
      and(eq(transactions.userId, userId), eq(transactions.accountId, dropId)),
    );
  const keepTx = await db
    .select({
      importHash: transactions.importHash,
      externalRef: transactions.externalRef,
      symbol: transactions.symbol,
      transactionType: transactions.transactionType,
    })
    .from(transactions)
    .where(
      and(eq(transactions.userId, userId), eq(transactions.accountId, keepId)),
    );
  const keepHashes = new Set(
    keepTx
      .map((row) => row.importHash)
      .filter((hash): hash is string => Boolean(hash)),
  );
  const keepRefs = new Set(
    keepTx
      .map((row) => row.externalRef)
      .filter((ref): ref is string => Boolean(ref)),
  );
  const keepOpenings = new Set(
    keepTx
      .filter((row) => row.transactionType === "opening_balance")
      .map((row) => row.symbol.trim().toUpperCase()),
  );
  const deletedTx = dropTx.filter(
    (row) =>
      (row.importHash && keepHashes.has(row.importHash)) ||
      (row.externalRef && keepRefs.has(row.externalRef)) ||
      (row.transactionType === "opening_balance" &&
        keepOpenings.has(row.symbol.trim().toUpperCase())),
  );
  const deletedTxIds = new Set(deletedTx.map((row) => row.id));
  if (deletedTxIds.size > 0) {
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          inArray(transactions.id, [...deletedTxIds]),
        ),
      );
  }
  const moveTx = dropTx
    .filter((row) => !deletedTxIds.has(row.id))
    .map((row) => row.id);
  if (moveTx.length > 0) {
    await db
      .update(transactions)
      .set({ accountId: keepId, updatedAt: new Date() })
      .where(
        and(eq(transactions.userId, userId), inArray(transactions.id, moveTx)),
      );
  }

  const closed = (
    await db
      .select({ id: closedPositionsLegacy.id })
      .from(closedPositionsLegacy)
      .where(
        and(
          eq(closedPositionsLegacy.userId, userId),
          eq(closedPositionsLegacy.accountId, dropId),
        ),
      )
  ).map((row) => row.id);
  if (closed.length > 0) {
    await db
      .update(closedPositionsLegacy)
      .set({ accountId: keepId })
      .where(
        and(
          eq(closedPositionsLegacy.userId, userId),
          inArray(closedPositionsLegacy.id, closed),
        ),
      );
  }
  const dividendIds = (
    await db
      .select({ id: dividendsLegacy.id })
      .from(dividendsLegacy)
      .where(
        and(
          eq(dividendsLegacy.userId, userId),
          eq(dividendsLegacy.accountId, dropId),
        ),
      )
  ).map((row) => row.id);
  if (dividendIds.length > 0) {
    await db
      .update(dividendsLegacy)
      .set({ accountId: keepId })
      .where(
        and(
          eq(dividendsLegacy.userId, userId),
          inArray(dividendsLegacy.id, dividendIds),
        ),
      );
  }

  const dropHoldings = await db
    .select()
    .from(holdings)
    .where(and(eq(holdings.userId, userId), eq(holdings.accountId, dropId)));
  const keepSymbols = new Set(
    (
      await db
        .select({ symbol: holdings.symbol })
        .from(holdings)
        .where(and(eq(holdings.userId, userId), eq(holdings.accountId, keepId)))
    ).map((row) => row.symbol),
  );
  const deletedHoldings = dropHoldings.filter((row) =>
    keepSymbols.has(row.symbol),
  );
  const moveHoldings = dropHoldings
    .filter((row) => !keepSymbols.has(row.symbol))
    .map((row) => row.id);
  if (deletedHoldings.length > 0) {
    await db.delete(holdings).where(
      and(
        eq(holdings.userId, userId),
        inArray(
          holdings.id,
          deletedHoldings.map((row) => row.id),
        ),
      ),
    );
  }
  if (moveHoldings.length > 0) {
    await db
      .update(holdings)
      .set({ accountId: keepId, updatedAt: new Date() })
      .where(
        and(eq(holdings.userId, userId), inArray(holdings.id, moveHoldings)),
      );
  }

  return {
    transactions: moveTx,
    transactionsDeleted: deletedTx.map((row) => ({ ...row })),
    closedPositions: closed,
    dividends: dividendIds,
    holdings: moveHoldings,
    holdingsDeleted: deletedHoldings.map((row) => ({ ...row })),
  };
}

type EurOpeningRow = typeof transactions.$inferSelect;

async function loadEurOpening(
  db: CaptainDb,
  userId: string,
  accountId: string,
): Promise<EurOpeningRow | null> {
  const rows = await db
    .select()
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, accountId),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  return rows.find((row) => row.symbol.trim().toUpperCase() === "EUR") ?? null;
}

/** Keep's pre-move EUR opening, or null when the keep account had none. */
export function stageMissingKeepEurOpening(input: {
  keepEur: {
    quantity: unknown;
    price: unknown;
    amountEur: unknown;
    fxRate: unknown;
    transactionDate: unknown;
    notes: string | null;
    name: string | null;
  } | null;
  dropEur: Record<string, unknown> | null;
  movedIds: readonly string[];
  deletedRows: readonly Record<string, unknown>[];
}): {
  openingBefore: RepointedRefs["openingBefore"];
  movedIds: string[];
  deletedRows: Record<string, unknown>[];
  deleteMovedId: string | null;
} {
  const movedIds = [...input.movedIds];
  const deletedRows = input.deletedRows.map((row) => ({ ...row }));
  let deleteMovedId: string | null = null;
  const dropId =
    typeof input.dropEur?.id === "string" ? input.dropEur.id : null;
  // A moved drop opening is not the keep account's prior row. Park the
  // pre-move copy for undo and let the statement insert a new id.
  if (!input.keepEur && input.dropEur && dropId) {
    const at = movedIds.indexOf(dropId);
    if (at >= 0) {
      movedIds.splice(at, 1);
      deleteMovedId = dropId;
      if (!deletedRows.some((row) => row.id === dropId)) {
        deletedRows.push({ ...input.dropEur });
      }
    }
  }
  return {
    openingBefore: input.keepEur
      ? {
          quantity: String(input.keepEur.quantity),
          price:
            input.keepEur.price == null ? null : String(input.keepEur.price),
          amountEur: String(input.keepEur.amountEur),
          fxRate:
            input.keepEur.fxRate == null ? null : String(input.keepEur.fxRate),
          transactionDate: String(input.keepEur.transactionDate),
          notes: input.keepEur.notes,
          name: input.keepEur.name,
        }
      : null,
    movedIds,
    deletedRows,
    deleteMovedId,
  };
}

async function preferLiveOpening(
  db: CaptainDb,
  userId: string,
  keepId: string,
  plan: AccountMergePlan,
  openings: {
    keepEur: EurOpeningRow | null;
    dropEur: EurOpeningRow | null;
    legacy: {
      transactions: string[];
      transactionsDeleted: Record<string, unknown>[];
    };
  },
): Promise<{ before: RepointedRefs["openingBefore"]; createdIds: string[] }> {
  const statementId = plan.balanceSource?.statementId;
  if (!statementId) return { before: null, createdIds: [] };
  const [statement] = await db
    .select({
      closingBalance: accountStatements.closingBalance,
      periodEnd: accountStatements.periodEnd,
      currency: accountStatements.currency,
    })
    .from(accountStatements)
    .where(
      and(
        eq(accountStatements.userId, userId),
        eq(accountStatements.id, statementId),
      ),
    )
    .limit(1);
  const closing = Number(statement?.closingBalance);
  const asOf = statement?.periodEnd ? String(statement.periodEnd) : "";
  if (
    statement?.currency.toUpperCase() !== "EUR" ||
    !Number.isFinite(closing) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(asOf)
  ) {
    return { before: null, createdIds: [] };
  }
  const staged = stageMissingKeepEurOpening({
    keepEur: openings.keepEur,
    dropEur: openings.dropEur
      ? ({ ...openings.dropEur } as Record<string, unknown>)
      : null,
    movedIds: openings.legacy.transactions,
    deletedRows: openings.legacy.transactionsDeleted,
  });
  openings.legacy.transactions = staged.movedIds;
  openings.legacy.transactionsDeleted = staged.deletedRows;
  if (staged.deleteMovedId) {
    await db
      .delete(transactions)
      .where(
        and(
          eq(transactions.userId, userId),
          eq(transactions.id, staged.deleteMovedId),
        ),
      );
  }
  const beforeRows = await db
    .select({ id: transactions.id })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, keepId),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  const beforeIds = new Set(beforeRows.map((row) => row.id));
  await upsertOpeningBalanceTransaction(db, userId, {
    accountId: keepId,
    symbol: "EUR",
    quantity: closing,
    transactionDate: asOf,
    notes: "statement_closing",
  });
  const afterRows = await db
    .select({ id: transactions.id, symbol: transactions.symbol })
    .from(transactions)
    .where(
      and(
        eq(transactions.userId, userId),
        eq(transactions.accountId, keepId),
        eq(transactions.transactionType, "opening_balance"),
      ),
    );
  const createdIds = afterRows
    .map((row) => row.id)
    .filter((id) => !beforeIds.has(id) && id !== staged.deleteMovedId);
  if (!openings.keepEur) {
    for (const row of afterRows) {
      if (row.symbol.trim().toUpperCase() !== "EUR") continue;
      if (row.id === staged.deleteMovedId || beforeIds.has(row.id)) continue;
      if (!createdIds.includes(row.id)) createdIds.push(row.id);
    }
  }
  return { before: staged.openingBefore, createdIds };
}
