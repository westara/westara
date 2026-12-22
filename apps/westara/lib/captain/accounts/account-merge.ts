import "server-only";

import { and, eq, gt, inArray, isNotNull, isNull, lte, ne } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import { syncAccountConnectionStatusFromLiveSources } from "@/lib/captain/accounts/account-link-extras";
import { lockAccountMergeTx } from "@/lib/captain/accounts/account-merge-lock";
import {
  type ApplyAccountMergeInput,
  type ApplyAccountMergeResult,
  accountHasDependents,
  asCarried,
  asDropped,
  asRefs,
  bucketsFor,
  loadMergeContext,
} from "@/lib/captain/accounts/account-merge-model";

export type { ApplyAccountMergeInput, ApplyAccountMergeResult };

import {
  ACCOUNT_MERGE_RESTORE_DAYS,
  accountMergeUnresolvedAmbiguous,
  planAccountMerge,
} from "@/lib/captain/accounts/account-merge-shared";
import { applyPlanInTx } from "@/lib/captain/accounts/account-merge-write";
import { recordStaffDomainMutation } from "@/lib/captain/audit/domain-mutation-audit";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import {
  rebuildAllHoldingsWithDb,
  upsertOpeningBalanceTransaction,
} from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesForActorAndOwner } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { withOwnerDb } from "@/lib/db";
import {
  accountMergeBatches,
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
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function applyAccountMerge(
  input: ApplyAccountMergeInput,
): Promise<ApplyAccountMergeResult> {
  const resolutions = input.resolutions ?? {};
  const scope = await resolveHouseholdLedgerScope(
    input.actorUserId,
    input.personFilter ?? { kind: "all" },
  );
  const ledgerUserId = assertLedgerWriteUserId(scope);
  const applied = await withHouseholdLedgerWrite(scope, async (db) => {
    await lockAccountMergeTx(db, ledgerUserId);
    // A merged (deactivated) account must not merge again: a second or
    // concurrent apply that waited on the lock is refused here.
    const states = await db
      .select({ id: accounts.id, isActive: accounts.isActive })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, ledgerUserId),
          inArray(accounts.id, [input.keepAccountId, input.dropAccountId]),
        ),
      );
    if (states.some((row) => row.isActive === false)) {
      throw new DomainError("ACCOUNT_MERGE_NOT_FOUND", { httpStatus: 409 });
    }
    const loaded = await loadMergeContext(
      db,
      ledgerUserId,
      input.keepAccountId,
      input.dropAccountId,
    );
    const plan = planAccountMerge(
      loaded.keep,
      loaded.drop,
      loaded.bookings,
      loaded.links,
    );
    if (!plan.ok) {
      throw new DomainError(`ACCOUNT_MERGE_${plan.reason?.toUpperCase()}`, {
        httpStatus: plan.reason === "owner" ? 403 : 409,
      });
    }
    const unresolved = accountMergeUnresolvedAmbiguous(
      plan,
      input.dropAccountId,
      loaded.bookings,
      resolutions,
    );
    if (unresolved.length > 0) {
      throw new DomainError("ACCOUNT_MERGE_AMBIGUOUS", { httpStatus: 409 });
    }
    const written = await applyPlanInTx(
      db,
      ledgerUserId,
      input.keepAccountId,
      input.dropAccountId,
      plan,
      loaded.stored,
      resolutions,
    );
    const restoreUntil = new Date(
      Date.now() + ACCOUNT_MERGE_RESTORE_DAYS * 86_400_000,
    );
    const [batch] = await db
      .insert(accountMergeBatches)
      .values({
        userId: ledgerUserId,
        keepAccountId: input.keepAccountId,
        dropAccountSnapshot: loaded.snapshot,
        movedIds: written.movedIds,
        droppedRows: written.dropped,
        carriedFields: written.carried,
        repointedRefs: written.refs,
        restoreUntil,
      })
      .returning({ id: accountMergeBatches.id });
    if (!batch)
      throw new DomainError("ACCOUNT_MERGE_NOT_FOUND", { httpStatus: 500 });
    return {
      batchId: batch.id,
      keepAccountId: input.keepAccountId,
      dropAccountId: input.dropAccountId,
      restoreUntil: restoreUntil.toISOString(),
      pairCount: plan.pairs.length,
      moveCount: written.movedIds.length,
      droppedCount: written.dropped.length,
    };
  });

  await recordStaffDomainMutation({
    actorUserId: input.actorUserId,
    action: "data.account.merge",
    entityType: "account",
    entityId: input.keepAccountId,
    metadata: {
      keepAccountId: applied.keepAccountId,
      dropAccountId: applied.dropAccountId,
      batchId: applied.batchId,
      pairCount: applied.pairCount,
      moveCount: applied.moveCount,
      droppedCount: applied.droppedCount,
      dataUserId: ledgerUserId,
    },
  });
  await revalidateFleetBridgeCachesForActorAndOwner(
    input.actorUserId,
    ledgerUserId,
  );
  return applied;
}

export async function undoAccountMerge(input: {
  actorUserId: string;
  batchId: string;
  personFilter?: HouseholdPersonFilter;
}): Promise<{ batchId: string; keepAccountId: string; dropAccountId: string }> {
  const scope = await resolveHouseholdLedgerScope(
    input.actorUserId,
    input.personFilter ?? { kind: "all" },
  );
  const ledgerUserId = assertLedgerWriteUserId(scope);
  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    await lockAccountMergeTx(db, ledgerUserId);
    const [batch] = await db
      .select()
      .from(accountMergeBatches)
      .where(
        and(
          eq(accountMergeBatches.id, input.batchId),
          eq(accountMergeBatches.userId, ledgerUserId),
        ),
      )
      .limit(1);
    if (!batch) {
      throw new DomainError("ACCOUNT_MERGE_NOT_FOUND", { httpStatus: 404 });
    }
    if (batch.restoredAt) {
      throw new DomainError("ACCOUNT_MERGE_ALREADY_RESTORED", {
        httpStatus: 409,
      });
    }
    if (batch.purgedAt || batch.restoreUntil.getTime() <= Date.now()) {
      throw new DomainError("ACCOUNT_MERGE_RESTORE_EXPIRED", {
        httpStatus: 409,
      });
    }
    const snapshot = batch.dropAccountSnapshot as { id?: string };
    const dropAccountId = snapshot.id;
    if (!dropAccountId) {
      throw new DomainError("ACCOUNT_MERGE_NOT_FOUND", { httpStatus: 409 });
    }
    // Undo runs newest first. A later merge that still involves either
    // account (or a keep account that was merged away since) would send the
    // rows back from the wrong place, so undo that one first.
    const [keepRow] = await db
      .select({ isActive: accounts.isActive })
      .from(accounts)
      .where(
        and(
          eq(accounts.userId, ledgerUserId),
          eq(accounts.id, batch.keepAccountId),
        ),
      )
      .limit(1);
    if (!keepRow?.isActive) {
      throw new DomainError("ACCOUNT_MERGE_UNDO_ORDER", { httpStatus: 409 });
    }
    const newer = await db
      .select({
        keepAccountId: accountMergeBatches.keepAccountId,
        dropAccountSnapshot: accountMergeBatches.dropAccountSnapshot,
      })
      .from(accountMergeBatches)
      .where(
        and(
          eq(accountMergeBatches.userId, ledgerUserId),
          ne(accountMergeBatches.id, batch.id),
          gt(accountMergeBatches.createdAt, batch.createdAt),
          isNull(accountMergeBatches.restoredAt),
          isNull(accountMergeBatches.purgedAt),
        ),
      );
    const touched = new Set([batch.keepAccountId, dropAccountId]);
    if (
      newer.some(
        (row) =>
          touched.has(row.keepAccountId) ||
          touched.has(
            String(
              (row.dropAccountSnapshot as { id?: unknown } | null)?.id ?? "",
            ),
          ),
      )
    ) {
      throw new DomainError("ACCOUNT_MERGE_UNDO_ORDER", { httpStatus: 409 });
    }
    const keepAccountId = batch.keepAccountId;
    const dropped = asDropped(batch.droppedRows);
    const carried = asCarried(batch.carriedFields);
    const refs = asRefs(batch.repointedRefs);
    const tombstoneIds = dropped
      .map((row) => row.tombstoneId)
      .filter((id): id is string => Boolean(id));
    if (tombstoneIds.length > 0) {
      await db
        .delete(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            inArray(budgetTransactions.id, tombstoneIds),
          ),
        );
    }
    for (const item of dropped) {
      const row = item.booking;
      await db.insert(budgetTransactions).values({
        id: row.id,
        userId: row.userId,
        accountId: row.accountId,
        statementId: row.statementId,
        contractId: row.contractId,
        date: row.date,
        payee: row.payee,
        bankPayee: row.bankPayee,
        amount: row.amount,
        flow: row.flow,
        category: row.category,
        notes: row.notes,
        importHash: row.importHash,
        importNote: row.importNote,
        cleared: row.cleared,
        transferPairId: row.transferPairId,
        splitParentId: row.splitParentId,
        splitRole: row.splitRole,
        createdAt: new Date(row.createdAt),
        updatedAt: new Date(row.updatedAt),
      });
    }
    if (batch.movedIds.length > 0) {
      await db
        .update(budgetTransactions)
        .set({ accountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            eq(budgetTransactions.accountId, keepAccountId),
            inArray(budgetTransactions.id, batch.movedIds),
          ),
        );
    }
    const undoBuckets: {
      date: string;
      category: string;
      flow: "income" | "expense";
    }[] = [];
    for (const item of carried) {
      const [current] = await db
        .select({
          date: budgetTransactions.date,
          category: budgetTransactions.category,
          flow: budgetTransactions.flow,
        })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            eq(budgetTransactions.id, item.id),
          ),
        )
        .limit(1);
      if (current) {
        const flow = current.flow === "income" ? "income" : "expense";
        undoBuckets.push({
          date: current.date,
          category: current.category,
          flow,
        });
        undoBuckets.push({ date: current.date, category: item.category, flow });
      }
      await db
        .update(budgetTransactions)
        .set({
          category: item.category,
          notes: item.notes,
          contractId: item.contractId,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            eq(budgetTransactions.id, item.id),
          ),
        );
      // Only rows still on the kept account go back.
      await db
        .update(budgetTransactions)
        .set({ accountId: item.accountId })
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            eq(budgetTransactions.id, item.id),
            eq(budgetTransactions.accountId, keepAccountId),
          ),
        );
      for (const receipt of item.receipts) {
        await db
          .update(budgetReceiptMatches)
          .set({ identityId: receipt.identityId })
          .where(
            and(
              eq(budgetReceiptMatches.userId, ledgerUserId),
              eq(budgetReceiptMatches.id, receipt.id),
            ),
          );
      }
      for (const leg of item.legs) {
        await db
          .update(budgetTransactions)
          .set({
            splitParentId: leg.splitParentId,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(budgetTransactions.userId, ledgerUserId),
              eq(budgetTransactions.id, leg.id),
            ),
          );
        await db
          .update(budgetTransactions)
          .set({ accountId: leg.accountId })
          .where(
            and(
              eq(budgetTransactions.userId, ledgerUserId),
              eq(budgetTransactions.id, leg.id),
              eq(budgetTransactions.accountId, keepAccountId),
            ),
          );
      }
    }
    for (const pair of refs.transferPairs) {
      await db
        .update(budgetTransactions)
        .set({ transferPairId: pair.transferPairId, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.userId, ledgerUserId),
            eq(budgetTransactions.id, pair.id),
          ),
        );
    }
    if (refs.statements.length > 0) {
      await db
        .update(accountStatements)
        .set({ accountId: dropAccountId })
        .where(
          and(
            eq(accountStatements.userId, ledgerUserId),
            inArray(accountStatements.id, refs.statements),
          ),
        );
    }
    if (refs.rules.length > 0) {
      await db
        .update(budgetRules)
        .set({ destinationAccountId: dropAccountId })
        .where(
          and(
            eq(budgetRules.userId, ledgerUserId),
            inArray(budgetRules.id, refs.rules),
          ),
        );
    }
    if (refs.contracts.length > 0) {
      await db
        .update(householdContracts)
        .set({ paymentAccountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(householdContracts.userId, ledgerUserId),
            inArray(householdContracts.id, refs.contracts),
          ),
        );
    }
    if (refs.contractLoans.length > 0) {
      await db
        .update(householdContracts)
        .set({ linkedLoanAccountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(householdContracts.userId, ledgerUserId),
            inArray(householdContracts.id, refs.contractLoans),
          ),
        );
    }
    if (refs.linkedLoans.length > 0) {
      await db
        .update(accounts)
        .set({ linkedLoanAccountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(accounts.userId, ledgerUserId),
            inArray(accounts.id, refs.linkedLoans),
          ),
        );
    }
    for (const connection of refs.connections) {
      await db
        .update(bankAisConnections)
        .set({
          accountId: connection.accountId,
          status: connection.status,
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(bankAisConnections.userId, ledgerUserId),
            eq(bankAisConnections.id, connection.id),
          ),
        );
    }
    if (refs.transactions.length > 0) {
      await db
        .update(transactions)
        .set({ accountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(transactions.userId, ledgerUserId),
            eq(transactions.accountId, keepAccountId),
            inArray(transactions.id, refs.transactions),
          ),
        );
    }
    for (const row of refs.transactionsDeleted) {
      await db
        .insert(transactions)
        .values(row as typeof transactions.$inferInsert);
    }
    if (refs.closedPositions.length > 0) {
      await db
        .update(closedPositionsLegacy)
        .set({ accountId: dropAccountId })
        .where(
          and(
            eq(closedPositionsLegacy.userId, ledgerUserId),
            inArray(closedPositionsLegacy.id, refs.closedPositions),
          ),
        );
    }
    if (refs.dividends.length > 0) {
      await db
        .update(dividendsLegacy)
        .set({ accountId: dropAccountId })
        .where(
          and(
            eq(dividendsLegacy.userId, ledgerUserId),
            inArray(dividendsLegacy.id, refs.dividends),
          ),
        );
    }
    if (refs.holdings.length > 0) {
      await db
        .update(holdings)
        .set({ accountId: dropAccountId, updatedAt: new Date() })
        .where(
          and(
            eq(holdings.userId, ledgerUserId),
            eq(holdings.accountId, keepAccountId),
            inArray(holdings.id, refs.holdings),
          ),
        );
    }
    for (const row of refs.holdingsDeleted) {
      await db.insert(holdings).values(row as typeof holdings.$inferInsert);
    }
    if (refs.openingCreatedIds.length > 0) {
      await db
        .delete(transactions)
        .where(
          and(
            eq(transactions.userId, ledgerUserId),
            inArray(transactions.id, refs.openingCreatedIds),
          ),
        );
    }
    if (refs.openingBefore) {
      const before = refs.openingBefore;
      await upsertOpeningBalanceTransaction(db, ledgerUserId, {
        accountId: batch.keepAccountId,
        symbol: "EUR",
        quantity: Number(before.quantity),
        avgCost: before.price == null ? null : Number(before.price),
        transactionDate: before.transactionDate,
        notes: before.notes,
        name: before.name,
        fxRate: before.fxRate == null ? null : Number(before.fxRate),
        amountBase: Number(before.amountEur),
      });
    }
    await db
      .update(accounts)
      .set({ isActive: true, updatedAt: new Date() })
      .where(
        and(eq(accounts.userId, ledgerUserId), eq(accounts.id, dropAccountId)),
      );
    for (const bucket of undoBuckets) {
      await rollupForTransaction(
        db,
        ledgerUserId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }
    for (const bucket of bucketsFor(
      dropped.map((row) => row.booking),
    ).values()) {
      await rollupForTransaction(
        db,
        ledgerUserId,
        bucket.date,
        bucket.category,
        bucket.flow,
      );
    }
    await rebuildAllHoldingsWithDb(db, ledgerUserId);
    await syncAccountConnectionStatusFromLiveSources(
      db,
      ledgerUserId,
      batch.keepAccountId,
    );
    await syncAccountConnectionStatusFromLiveSources(
      db,
      ledgerUserId,
      dropAccountId,
    );
    await db
      .update(accountMergeBatches)
      .set({ restoredAt: new Date() })
      .where(eq(accountMergeBatches.id, batch.id));
    return {
      batchId: batch.id,
      keepAccountId: batch.keepAccountId,
      dropAccountId,
    };
  });
  await revalidateFleetBridgeCachesForActorAndOwner(
    input.actorUserId,
    ledgerUserId,
  );
  return result;
}

function mergeDropAccountId(snapshot: unknown): string | null {
  const id = (snapshot as { id?: unknown } | null)?.id;
  return typeof id === "string" && id.length > 0 ? id : null;
}

function expiredMergeBatchClear(now: Date, dropId: string | null) {
  return {
    purgedAt: now,
    droppedRows: [],
    carriedFields: [],
    repointedRefs: {},
    movedIds: [],
    dropAccountSnapshot: dropId ? { id: dropId } : {},
  };
}

export async function purgeExpiredAccountMergeBatches(): Promise<{
  purged: number;
}> {
  const now = new Date();
  return withOwnerDb(async (db) => {
    const due = await db
      .select({
        id: accountMergeBatches.id,
        userId: accountMergeBatches.userId,
      })
      .from(accountMergeBatches)
      .where(
        and(
          lte(accountMergeBatches.restoreUntil, now),
          isNull(accountMergeBatches.purgedAt),
        ),
      );
    const byUser = new Map<string, string[]>();
    for (const batch of due) {
      const list = byUser.get(batch.userId) ?? [];
      list.push(batch.id);
      byUser.set(batch.userId, list);
    }
    let purged = 0;
    for (const [userId, batchIds] of byUser) {
      // Undo holds this lock until restored_at is set. Wait, then touch the batch.
      purged += await db.transaction(async (tx) => {
        await lockAccountMergeTx(tx, userId);
        let count = 0;
        for (const batchId of batchIds) {
          const [fresh] = await tx
            .select({
              id: accountMergeBatches.id,
              restoredAt: accountMergeBatches.restoredAt,
              purgedAt: accountMergeBatches.purgedAt,
              dropAccountSnapshot: accountMergeBatches.dropAccountSnapshot,
            })
            .from(accountMergeBatches)
            .where(eq(accountMergeBatches.id, batchId))
            .limit(1);
          if (!fresh || fresh.purgedAt) continue;
          const dropId = mergeDropAccountId(fresh.dropAccountSnapshot);
          if (fresh.restoredAt) {
            // Undo already finished. Blank the expired snapshot; keep the account.
            const cleared = await tx
              .update(accountMergeBatches)
              .set(expiredMergeBatchClear(now, dropId))
              .where(
                and(
                  eq(accountMergeBatches.id, fresh.id),
                  isNotNull(accountMergeBatches.restoredAt),
                  isNull(accountMergeBatches.purgedAt),
                ),
              )
              .returning({ id: accountMergeBatches.id });
            count += cleared.length;
            continue;
          }
          const claimed = await tx
            .update(accountMergeBatches)
            .set(expiredMergeBatchClear(now, dropId))
            .where(
              and(
                eq(accountMergeBatches.id, fresh.id),
                isNull(accountMergeBatches.restoredAt),
                isNull(accountMergeBatches.purgedAt),
              ),
            )
            .returning({ id: accountMergeBatches.id });
          if (claimed.length === 0) continue;
          if (dropId) {
            // Keep the account while anything still points at it: a late sync
            // write, a broker link or a statement would cascade with it.
            const leftover = await accountHasDependents(tx, userId, dropId);
            if (!leftover) {
              await tx
                .delete(accounts)
                .where(
                  and(
                    eq(accounts.userId, userId),
                    eq(accounts.id, dropId),
                    eq(accounts.isActive, false),
                  ),
                );
            }
          }
          count += 1;
        }
        return count;
      });
    }
    return { purged };
  });
}
