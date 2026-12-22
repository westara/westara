import "server-only";

import {
  and,
  eq,
  inArray,
  isNotNull,
  isNull,
  like,
  lte,
  or,
} from "drizzle-orm";
import {
  assertBankOpenBanking,
  listBankAisConnections,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import { bankAisConnectionOwnerUserId } from "@/lib/captain/bank-ais/bank-ais-disconnect";
import {
  BANK_AIS_WIPE_AUDIT_ACTION,
  type BankAisWipeEvent,
  bankAisVendorGroupAllowsWipe,
  bankAisWipeRestoreLogbookFeeFields,
  bankAisWipeRestoreUntil,
} from "@/lib/captain/bank-ais/bank-ais-disconnect-shared";
import {
  BANK_AIS_IMPORT_HASH_PREFIX,
  type BankAisConnectionRow,
  bankAisVendorGroupRowsForDisconnect,
  selectBankAisWipableRows,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { rollupForTransaction } from "@/lib/captain/budget/budget-transactions-rollup";
import { rebuildAllHoldingsWithDb } from "@/lib/captain/fleet/holdings-projection";
import { revalidateFleetBridgeCachesAsync } from "@/lib/captain/fleet/invalidate-fleet-caches";
import { activitySymbolsThatCanOpenHoldings } from "@/lib/captain/import/import-symbol-quota-shared";
import { withOwnerDb, withUserDb } from "@/lib/db";
import {
  aisImportWipeBatches,
  auditLog,
  budgetTransactions,
  transactions,
} from "@/lib/db/domain-schema";
import { assertSymbolQuotaForSymbols } from "@/lib/entitlements/symbol-quota";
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
import { logger } from "@/lib/logger";

function jsonSafe(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value));
}

function hostIdsFor(remotes: readonly BankAisConnectionRow[]): string[] {
  return [
    ...new Set(
      remotes
        .map((row) => row.accountId?.trim())
        .filter((id): id is string => Boolean(id)),
    ),
  ];
}

async function recordWipeAudit(input: {
  userId: string;
  connectionId: string | null;
  event: BankAisWipeEvent;
  provider: string;
  cashCount?: number;
  logbookCount?: number;
  accountCount?: number;
}): Promise<void> {
  try {
    await withUserDb(input.userId, async (db) => {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: BANK_AIS_WIPE_AUDIT_ACTION,
        entityType: "ais_import_wipe_batch",
        entityId: input.connectionId,
        metadata: {
          event: input.event,
          provider: input.provider,
          ...(input.cashCount != null ? { cashCount: input.cashCount } : {}),
          ...(input.logbookCount != null
            ? { logbookCount: input.logbookCount }
            : {}),
          ...(input.accountCount != null
            ? { accountCount: input.accountCount }
            : {}),
        },
      });
    });
  } catch (err) {
    logger.warn("bank_ais.wipe_audit_failed", {
      event: input.event,
      message: err instanceof Error ? err.message.slice(0, 180) : "error",
    });
  }
}

export type BankAisWipeCounts = {
  cashCount: number;
  logbookCount: number;
  accountIds: string[];
};

export async function previewBankAisWipeCounts(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisWipeCounts> {
  await assertBankOpenBanking(actorUserId);
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const origin = listed.find((row) => row.id === connectionId);
  if (!origin) throw new Error("CONNECTION_NOT_FOUND");
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const ownerUserId = await bankAisConnectionOwnerUserId(scope, origin.id);
  if (!ownerUserId) throw new Error("CONNECTION_NOT_FOUND");
  const remotes = bankAisVendorGroupRowsForDisconnect(origin, listed, {
    includeRevokedSiblings: true,
  });
  const hostIds = hostIdsFor(remotes);
  if (hostIds.length === 0) {
    return { cashCount: 0, logbookCount: 0, accountIds: [] };
  }
  const prefix = `${BANK_AIS_IMPORT_HASH_PREFIX}%`;
  return withHouseholdLedgerWrite(scope, async (db) => {
    const cashCandidates = await db
      .select({
        id: budgetTransactions.id,
        accountId: budgetTransactions.accountId,
        importHash: budgetTransactions.importHash,
      })
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, ownerUserId),
          inArray(budgetTransactions.accountId, hostIds),
          isNotNull(budgetTransactions.importHash),
          like(budgetTransactions.importHash, prefix),
        ),
      );
    const cashRows = selectBankAisWipableRows(cashCandidates, {
      provider: origin.provider,
      remotes,
      hostIds,
    });
    const logbookCandidates = await db
      .select({
        id: transactions.id,
        accountId: transactions.accountId,
        importHash: transactions.importHash,
        externalRef: transactions.externalRef,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ownerUserId),
          inArray(transactions.accountId, hostIds),
          or(
            like(transactions.importHash, prefix),
            like(transactions.externalRef, prefix),
          ),
        ),
      );
    const logbookRows = selectBankAisWipableRows(
      logbookCandidates.map((row) => ({
        id: row.id,
        accountId: row.accountId,
        importHash: row.importHash ?? row.externalRef,
      })),
      { provider: origin.provider, remotes, hostIds },
    );
    return {
      cashCount: cashRows.length,
      logbookCount: logbookRows.length,
      accountIds: hostIds,
    };
  });
}

export async function wipeBankAisVendorGroupHistory(
  actorUserId: string,
  connectionId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  batchId: string;
  cashCount: number;
  logbookCount: number;
  restoreUntil: string;
}> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const listed = await listBankAisConnections(actorUserId, personFilter);
  const origin = listed.find((row) => row.id === connectionId);
  if (!origin) throw new Error("CONNECTION_NOT_FOUND");
  const ownerUserId = await bankAisConnectionOwnerUserId(scope, origin.id);
  if (!ownerUserId) throw new Error("CONNECTION_NOT_FOUND");
  if (
    !canWriteHouseholdLedgerRow({
      actorUserId: scope.actorUserId,
      actorRole: scope.role,
      rowUserId: ownerUserId,
      filter: scope.filter,
    })
  ) {
    throw new HouseholdWriteAccessError();
  }

  const remotes = bankAisVendorGroupRowsForDisconnect(origin, listed, {
    includeRevokedSiblings: true,
  });
  if (!bankAisVendorGroupAllowsWipe(remotes)) {
    throw new Error("WIPE_STILL_CONNECTED");
  }
  const hostIds = hostIdsFor(remotes);
  if (hostIds.length === 0) {
    throw new Error("NOTHING_TO_WIPE");
  }
  const prefix = `${BANK_AIS_IMPORT_HASH_PREFIX}%`;
  const now = new Date();
  const restoreUntil = bankAisWipeRestoreUntil(now);

  const result = await withHouseholdLedgerWrite(scope, async (db) => {
    const cashCandidates = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.userId, ownerUserId),
          inArray(budgetTransactions.accountId, hostIds),
          isNotNull(budgetTransactions.importHash),
          like(budgetTransactions.importHash, prefix),
        ),
      );
    const cashRows = selectBankAisWipableRows(cashCandidates, {
      provider: origin.provider,
      remotes,
      hostIds,
    }).filter((row) =>
      canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: row.userId,
        filter: scope.filter,
      }),
    );

    const logbookCandidates = await db
      .select()
      .from(transactions)
      .where(
        and(
          eq(transactions.userId, ownerUserId),
          inArray(transactions.accountId, hostIds),
          or(
            like(transactions.importHash, prefix),
            like(transactions.externalRef, prefix),
          ),
        ),
      );
    const logbookIds = new Set(
      selectBankAisWipableRows(
        logbookCandidates.map((row) => ({
          id: row.id,
          accountId: row.accountId,
          importHash: row.importHash ?? row.externalRef,
        })),
        { provider: origin.provider, remotes, hostIds },
      ).map((row) => row.id),
    );
    const logbookRows = logbookCandidates.filter((row) =>
      logbookIds.has(row.id),
    );

    if (cashRows.length === 0 && logbookRows.length === 0) {
      throw new Error("NOTHING_TO_WIPE");
    }

    const [batch] = await db
      .insert(aisImportWipeBatches)
      .values({
        userId: ownerUserId,
        originConnectionId: origin.id,
        vendorConnectionId: origin.vendorConnectionId,
        provider: origin.provider,
        accountIds: hostIds,
        cashCount: cashRows.length,
        logbookCount: logbookRows.length,
        cashPayload: jsonSafe(cashRows),
        logbookPayload: jsonSafe(logbookRows),
        restoreUntil,
      })
      .returning({ id: aisImportWipeBatches.id });
    if (!batch) throw new Error("WIPE_ARCHIVE_FAILED");

    if (cashRows.length > 0) {
      await db.delete(budgetTransactions).where(
        and(
          eq(budgetTransactions.userId, ownerUserId),
          inArray(
            budgetTransactions.id,
            cashRows.map((row) => row.id),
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
      for (const row of cashRows) {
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
    }

    if (logbookRows.length > 0) {
      await db.delete(transactions).where(
        and(
          eq(transactions.userId, ownerUserId),
          inArray(
            transactions.id,
            logbookRows.map((row) => row.id),
          ),
        ),
      );
      await rebuildAllHoldingsWithDb(db, ownerUserId);
    }

    return {
      batchId: batch.id,
      cashCount: cashRows.length,
      logbookCount: logbookRows.length,
    };
  });

  if (result.logbookCount > 0) {
    revalidateFleetBridgeCachesAsync(ownerUserId);
  }
  await recordWipeAudit({
    userId: ownerUserId,
    connectionId: origin.id,
    event: "wiped",
    provider: origin.provider,
    cashCount: result.cashCount,
    logbookCount: result.logbookCount,
    accountCount: hostIds.length,
  });
  logger.info("bank_ais.wipe_archived", {
    cash: result.cashCount,
    logbook: result.logbookCount,
  });
  return {
    ...result,
    restoreUntil: restoreUntil.toISOString(),
  };
}

export type BankAisWipeBatchRow = {
  id: string;
  originConnectionId: string | null;
  vendorConnectionId: string | null;
  cashCount: number;
  logbookCount: number;
  accountCount: number;
  createdAt: string;
  restoreUntil: string;
  restoredAt: string | null;
  canRestore: boolean;
};

export async function listBankAisWipeBatches(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BankAisWipeBatchRow[]> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return [];
  return withHouseholdLedgerWrite(scope, async (db) => {
    const rows = await db
      .select()
      .from(aisImportWipeBatches)
      .where(
        and(
          ledgerUserIdPredicate(
            aisImportWipeBatches.userId,
            scope.filterUserIds,
          ),
          isNull(aisImportWipeBatches.purgedAt),
        ),
      );
    return rows
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map((row) => ({
        id: row.id,
        originConnectionId: row.originConnectionId,
        vendorConnectionId: row.vendorConnectionId,
        cashCount: row.cashCount,
        logbookCount: row.logbookCount,
        accountCount: row.accountIds.length,
        createdAt: row.createdAt.toISOString(),
        restoreUntil: row.restoreUntil.toISOString(),
        restoredAt: row.restoredAt?.toISOString() ?? null,
        canRestore: canWriteHouseholdLedgerRow({
          actorUserId: scope.actorUserId,
          actorRole: scope.role,
          rowUserId: row.userId,
          filter: scope.filter,
        }),
      }));
  });
}

export async function restoreBankAisWipeBatch(
  actorUserId: string,
  batchId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{ cashRestored: number; logbookRestored: number }> {
  await assertBankOpenBanking(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) {
    throw new Error("WIPE_BATCH_NOT_FOUND");
  }
  const now = new Date();
  const restored = await withHouseholdLedgerWrite(scope, async (db) => {
    const [batch] = await db
      .select()
      .from(aisImportWipeBatches)
      .where(
        and(
          eq(aisImportWipeBatches.id, batchId),
          ledgerUserIdPredicate(
            aisImportWipeBatches.userId,
            scope.filterUserIds,
          ),
        ),
      )
      .limit(1);
    if (!batch || batch.purgedAt) throw new Error("WIPE_BATCH_NOT_FOUND");
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: batch.userId,
        filter: scope.filter,
      })
    ) {
      throw new HouseholdWriteAccessError();
    }
    if (batch.restoredAt) {
      return {
        cashRestored: 0,
        logbookRestored: 0,
        already: true as const,
        userId: batch.userId,
      };
    }
    if (batch.restoreUntil.getTime() < now.getTime()) {
      throw new Error("WIPE_RESTORE_EXPIRED");
    }

    const cashRows = Array.isArray(batch.cashPayload)
      ? (batch.cashPayload as Array<Record<string, unknown>>)
      : [];
    const logbookRows = Array.isArray(batch.logbookPayload)
      ? (batch.logbookPayload as Array<Record<string, unknown>>)
      : [];

    let cashRestored = 0;
    for (const raw of cashRows) {
      const id = typeof raw.id === "string" ? raw.id : null;
      if (!id) continue;
      try {
        const inserted = await db
          .insert(budgetTransactions)
          .values({
            id,
            userId: batch.userId,
            accountId: typeof raw.accountId === "string" ? raw.accountId : null,
            statementId:
              typeof raw.statementId === "string" ? raw.statementId : null,
            contractId:
              typeof raw.contractId === "string" ? raw.contractId : null,
            date: String(raw.date ?? now.toISOString().slice(0, 10)),
            payee: typeof raw.payee === "string" ? raw.payee : "",
            bankPayee: typeof raw.bankPayee === "string" ? raw.bankPayee : null,
            amount: String(raw.amount ?? "0"),
            flow: raw.flow === "income" ? "income" : "expense",
            category:
              typeof raw.category === "string" ? raw.category : "Miscellaneous",
            notes: typeof raw.notes === "string" ? raw.notes : null,
            importHash:
              typeof raw.importHash === "string" ? raw.importHash : null,
            importNote:
              typeof raw.importNote === "string" ? raw.importNote : null,
            cleared: raw.cleared === true,
            transferPairId:
              typeof raw.transferPairId === "string"
                ? raw.transferPairId
                : null,
          })
          .onConflictDoNothing()
          .returning({ id: budgetTransactions.id });
        if (inserted.length === 0) continue;
        cashRestored += 1;
        await rollupForTransaction(
          db,
          batch.userId,
          String(raw.date ?? ""),
          typeof raw.category === "string" ? raw.category : "Miscellaneous",
          raw.flow === "income" ? "income" : "expense",
        );
      } catch (err) {
        logger.warn("bank_ais.wipe_restore_cash_row_failed", {
          message: err instanceof Error ? err.message.slice(0, 180) : "error",
        });
      }
    }

    let logbookRestored = 0;
    if (logbookRows.length > 0) {
      await assertSymbolQuotaForSymbols(
        actorUserId,
        activitySymbolsThatCanOpenHoldings(
          logbookRows.map((raw) => ({
            symbol: typeof raw.symbol === "string" ? raw.symbol : "",
            transactionType:
              typeof raw.transactionType === "string"
                ? raw.transactionType
                : "buy",
            quantity: Number(raw.quantity ?? 0),
            accountKey:
              typeof raw.accountId === "string" ? raw.accountId : null,
          })),
        ),
      );
      for (const raw of logbookRows) {
        const id = typeof raw.id === "string" ? raw.id : null;
        if (!id || typeof raw.accountId !== "string") continue;
        try {
          const inserted = await db
            .insert(transactions)
            .values({
              id,
              userId: batch.userId,
              accountId: raw.accountId,
              symbol: typeof raw.symbol === "string" ? raw.symbol : "UNKNOWN",
              name: typeof raw.name === "string" ? raw.name : null,
              transactionType:
                typeof raw.transactionType === "string"
                  ? (raw.transactionType as typeof transactions.$inferInsert.transactionType)
                  : "buy",
              quantity: String(raw.quantity ?? "0"),
              price: raw.price != null ? String(raw.price) : null,
              amount: String(raw.amount ?? "0"),
              fee: raw.fee != null ? String(raw.fee) : "0",
              tax: raw.tax != null ? String(raw.tax) : "0",
              currency: typeof raw.currency === "string" ? raw.currency : "EUR",
              fxRate: raw.fxRate != null ? String(raw.fxRate) : "1",
              amountEur: String(raw.amountEur ?? raw.amount ?? "0"),
              ...bankAisWipeRestoreLogbookFeeFields(raw),
              transactionDate: String(
                raw.transactionDate ?? now.toISOString().slice(0, 10),
              ),
              notes: typeof raw.notes === "string" ? raw.notes : null,
              importHash:
                typeof raw.importHash === "string" ? raw.importHash : null,
              externalRef:
                typeof raw.externalRef === "string" ? raw.externalRef : null,
            })
            .onConflictDoNothing()
            .returning({ id: transactions.id });
          if (inserted.length === 0) continue;
          logbookRestored += 1;
        } catch (err) {
          logger.warn("bank_ais.wipe_restore_logbook_row_failed", {
            message: err instanceof Error ? err.message.slice(0, 180) : "error",
          });
        }
      }
      await rebuildAllHoldingsWithDb(db, batch.userId);
    }

    await db
      .update(aisImportWipeBatches)
      .set({ restoredAt: now })
      .where(
        and(
          eq(aisImportWipeBatches.id, batch.id),
          ledgerUserIdPredicate(
            aisImportWipeBatches.userId,
            scope.filterUserIds,
          ),
        ),
      );

    return {
      cashRestored,
      logbookRestored,
      already: false as const,
      userId: batch.userId,
    };
  });

  if (restored.logbookRestored > 0 && restored.userId) {
    revalidateFleetBridgeCachesAsync(restored.userId);
  }

  await recordWipeAudit({
    userId: restored.userId ?? actorUserId,
    connectionId: batchId,
    event: "restored",
    provider: "finapi",
    cashCount: restored.cashRestored,
    logbookCount: restored.logbookRestored,
  });
  return {
    cashRestored: restored.cashRestored,
    logbookRestored: restored.logbookRestored,
  };
}

export async function purgeExpiredBankAisWipeBatches(): Promise<{
  purged: number;
}> {
  const now = new Date();
  const updated = await withOwnerDb(async (db) =>
    db
      .update(aisImportWipeBatches)
      .set({
        purgedAt: now,
        cashPayload: [],
        logbookPayload: [],
      })
      .where(
        and(
          lte(aisImportWipeBatches.restoreUntil, now),
          isNull(aisImportWipeBatches.purgedAt),
        ),
      )
      .returning({
        id: aisImportWipeBatches.id,
        userId: aisImportWipeBatches.userId,
      }),
  );
  for (const row of updated) {
    await recordWipeAudit({
      userId: row.userId,
      connectionId: row.id,
      event: "purged",
      provider: "finapi",
    });
  }
  return { purged: updated.length };
}
