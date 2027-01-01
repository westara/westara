import "server-only";

import { and, desc, eq, inArray, isNull } from "drizzle-orm";

import { DomainError } from "@/lib/api/domain-error-shared";
import {
  accountBookedUntilByContractIds,
  evidenceBookingsByContractIds,
  findLiveContractForRevealedBooking,
  headlineFromRevealedPayee,
  matchingUnlinkedBookingIds,
  matchingUnlinkedBookingIdsForContract,
  reconcileLiveContractEvidence,
  reconcileLiveContractEvidenceIfChanged,
  refreshContractLastSeenFromEvidence,
  revealContractBookingPayees,
} from "@/lib/captain/contracts/contracts-bookings";
import { createContractEvidenceRunCache } from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  assertContractsBookEnabled,
  assertContractsModule,
} from "@/lib/captain/contracts/contracts-gate";
import { withLaterPayeeDebits } from "@/lib/captain/contracts/contracts-later-debits";
import {
  contractNum,
  mapContractRows,
} from "@/lib/captain/contracts/contracts-map";
import { persistHouseholdContract } from "@/lib/captain/contracts/contracts-persist";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export { getContractsCommittedMonthly } from "@/lib/captain/contracts/contracts-committed";
export {
  assertContractsBookEnabled,
  assertContractsFeature,
  assertContractsModule,
  ContractsGateError,
  getContractsEnabled,
  hasContractsFeature,
} from "@/lib/captain/contracts/contracts-gate";
export { stripContractSecretsForAsk } from "@/lib/captain/contracts/contracts-map";
export {
  type ContractWriteInput,
  confirmSuggestedContracts,
  createHouseholdContract,
  deleteHouseholdContract,
  detachContractsCategory,
  markNoticeEmailsSent,
  patchHouseholdContract,
  persistHouseholdContract,
  rejectHouseholdContract,
  renameContractsCategory,
  splitContractAmountGroup,
  splitHouseholdContract,
} from "@/lib/captain/contracts/contracts-persist";

export { separateContractPrice } from "@/lib/captain/contracts/contracts-price-change";

export async function listHouseholdContracts(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<HouseholdContractRow[]> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  return withHouseholdLedgerDb(scope, async (db) => {
    const rows = await db
      .select()
      .from(householdContracts)
      .where(
        ledgerUserIdPredicate(householdContracts.userId, scope.filterUserIds),
      )
      .orderBy(desc(householdContracts.updatedAt));
    const ids = rows.map((row) => row.id);
    const [evidence, bookedUntil] = await Promise.all([
      evidenceBookingsByContractIds(db, ids),
      accountBookedUntilByContractIds(db, ids),
    ]);
    const mapped = await mapContractRows(rows, evidence);
    return withLaterPayeeDebits(
      db,
      mapped.map((row) => ({
        ...row,
        accountBookedUntil: bookedUntil.get(row.id) ?? null,
      })),
    );
  });
}

/**
 * One contract's display name, revealed with the book key, for a line that
 * names it (Haushalt Verträge „Nächste: …“). Same ledger scope as the
 * list. Null when the module is off, the row is gone or the name is hidden.
 */
export async function getHouseholdContractDisplayName(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
  contractId: string,
): Promise<string | null> {
  try {
    await assertContractsModule(actorUserId);
  } catch {
    return null;
  }
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;
  const rows = await withHouseholdLedgerDb(scope, (db) =>
    db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          ledgerUserIdPredicate(householdContracts.userId, scope.filterUserIds),
        ),
      )
      .limit(1),
  );
  if (rows.length === 0) return null;
  const [mapped] = await mapContractRows(rows, new Map());
  const name = mapped?.displayName.trim() ?? "";
  return name.length > 0 ? name : null;
}

/**
 * Attach later Actuals onto live contracts for this book.
 * Verträge calls this before listing so a renamed merchant picks up
 * history without a separate scan. Viewers and a missing write target skip.
 */
export async function reconcileHouseholdContractEvidence(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = scope.writeUserId;
  if (!writeUserId || scope.isReadOnly) return;
  await assertContractsBookEnabled(writeUserId);
  // The attach reads ~400 days of bookings and reveals their payees (about
  // 0.5 s). With no booking or contract change since its last run it finds
  // nothing, so a cheap fingerprint read decides.
  const settled = await withHouseholdLedgerWrite(scope, (db) =>
    reconcileLiveContractEvidenceIfChanged(
      db,
      writeUserId,
      contractEvidenceRuns,
    ),
  );
  // Only once committed: a rolled-back attach must run again next visit.
  if (settled) contractEvidenceRuns.remember(writeUserId, settled);
}

// On globalThis: dev re-evaluates server modules between requests, and a
// module-level cache would start empty every visit.
const contractEvidenceRunsGlobal = globalThis as typeof globalThis & {
  __westaraContractEvidenceRuns?: ReturnType<
    typeof createContractEvidenceRunCache
  >;
};
const contractEvidenceRuns =
  contractEvidenceRunsGlobal.__westaraContractEvidenceRuns ??
  createContractEvidenceRunCache();
contractEvidenceRunsGlobal.__westaraContractEvidenceRuns = contractEvidenceRuns;

export type MarkActualsContractResult = {
  row: HouseholdContractRow;
  matchingUnlinkedCount: number;
};

export async function markActualsAsContract(
  actorUserId: string,
  transactionId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<MarkActualsContractResult> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    await reconcileLiveContractEvidence(db, writeUserId);
    const [tx] = await db
      .select()
      .from(budgetTransactions)
      .where(
        and(
          eq(budgetTransactions.id, transactionId),
          eq(budgetTransactions.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!tx) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    if (tx.contractId) {
      const [existing] = await db
        .select()
        .from(householdContracts)
        .where(eq(householdContracts.id, tx.contractId))
        .limit(1);
      if (existing) {
        const evidence = await evidenceBookingsByContractIds(db, [existing.id]);
        const [mapped] = await mapContractRows([existing], evidence);
        if (mapped) {
          const matchingUnlinkedCount = (
            await matchingUnlinkedBookingIdsForContract(
              db,
              writeUserId,
              mapped.id,
            )
          ).length;
          return { row: mapped, matchingUnlinkedCount };
        }
      }
    }
    const [revealedTx] = await revealContractBookingPayees([
      {
        accountId: tx.accountId,
        payee: tx.payee,
        bankPayee: tx.bankPayee,
      },
    ]);
    const payee = revealedTx?.payee ?? tx.payee ?? "";
    const booking = {
      id: tx.id,
      payee,
      bankPayee: revealedTx?.bankPayee ?? tx.bankPayee,
      amount: contractNum(tx.amount) ?? 0,
      flow: tx.flow === "income" ? ("income" as const) : ("expense" as const),
      category: tx.category,
      transferPairId: tx.transferPairId,
    };
    const live = await findLiveContractForRevealedBooking(
      db,
      writeUserId,
      booking,
    );
    if (live) {
      await db
        .update(budgetTransactions)
        .set({ contractId: live.id, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.id, tx.id),
            eq(budgetTransactions.userId, writeUserId),
            isNull(budgetTransactions.contractId),
          ),
        );
      await refreshContractLastSeenFromEvidence(db, writeUserId, live.id);
      const evidence = await evidenceBookingsByContractIds(db, [live.id]);
      const [existing] = await db
        .select()
        .from(householdContracts)
        .where(eq(householdContracts.id, live.id))
        .limit(1);
      const [mapped] = existing
        ? await mapContractRows([existing], evidence)
        : [];
      if (mapped) {
        const matchingUnlinkedCount = (
          await matchingUnlinkedBookingIdsForContract(
            db,
            writeUserId,
            mapped.id,
          )
        ).length;
        return { row: mapped, matchingUnlinkedCount };
      }
    }
    const name = headlineFromRevealedPayee(payee);
    const created = await persistHouseholdContract(db, writeUserId, {
      displayName: name,
      category: tx.category,
      lastAmount: contractNum(tx.amount),
      cadence: "monthly",
      source: "rule",
      status: "active",
      evidenceTransactionIds: [tx.id],
      paymentAccountId: tx.accountId,
    });
    const matchingUnlinkedCount = (
      await matchingUnlinkedBookingIdsForContract(db, writeUserId, created.id)
    ).length;
    return { row: created, matchingUnlinkedCount };
  });
}

export async function unmarkActualsContract(
  actorUserId: string,
  transactionId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<void> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  await withHouseholdLedgerWrite(scope, async (db) => {
    await db
      .update(budgetTransactions)
      .set({ contractId: null, updatedAt: new Date() })
      .where(
        and(
          eq(budgetTransactions.id, transactionId),
          eq(budgetTransactions.userId, writeUserId),
        ),
      );
  });
}

export async function countMatchingUnlinkedBookings(
  actorUserId: string,
  payee: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
  excludeIds: readonly string[] = [],
): Promise<number> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerDb(scope, async (db) => {
    const ids = await matchingUnlinkedBookingIds(
      db,
      writeUserId,
      payee,
      excludeIds,
    );
    return ids.length;
  });
}

export async function attachMatchingBookingsToContract(
  actorUserId: string,
  contractId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ attached: number; row: HouseholdContractRow }> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  return withHouseholdLedgerWrite(scope, async (db) => {
    await reconcileLiveContractEvidence(db, writeUserId);
    const [existing] = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.id, contractId),
          eq(householdContracts.userId, writeUserId),
        ),
      )
      .limit(1);
    if (!existing) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    const ids = await matchingUnlinkedBookingIdsForContract(
      db,
      writeUserId,
      existing.id,
    );
    if (ids.length > 0) {
      await db
        .update(budgetTransactions)
        .set({ contractId: existing.id, updatedAt: new Date() })
        .where(
          and(
            eq(budgetTransactions.userId, writeUserId),
            inArray(budgetTransactions.id, ids),
          ),
        );
    }
    await refreshContractLastSeenFromEvidence(db, writeUserId, existing.id);
    const evidence = await evidenceBookingsByContractIds(db, [existing.id]);
    const [mapped] = await mapContractRows([existing], evidence);
    if (!mapped) throw new DomainError("NOT_FOUND", { httpStatus: 404 });
    return { attached: ids.length, row: mapped };
  });
}
