import "server-only";

import { and, eq, gte, lte, sql } from "drizzle-orm";

import { budgetTxNum } from "@/lib/captain/budget/budget-transactions-map-shared";
import {
  reconcileLiveContractEvidence,
  revealContractBookingPayees,
} from "@/lib/captain/contracts/contracts-bookings";
import {
  assertContractsBookEnabled,
  assertContractsModule,
} from "@/lib/captain/contracts/contracts-gate";
import { persistHouseholdContract } from "@/lib/captain/contracts/contracts-persist";
import {
  type ContractScanExistingCluster,
  type ContractScanSummary,
  collapseSuggestionsByRejectKey,
  existingClusterBlocksSuggestion,
  isUtilityContractCategory,
  scanContractSuggestions,
} from "@/lib/captain/contracts/contracts-scan-shared";
import {
  type HouseholdContractRow,
  isContractCadence,
  isContractKind,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  contractScanWindow,
  readContractScanSummary,
} from "@/lib/captain/contracts/contracts-suggestions";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import {
  assertLedgerWriteUserId,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export async function runContractPatternScan(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "me" },
): Promise<{ rows: HouseholdContractRow[]; summary: ContractScanSummary }> {
  await assertContractsModule(actorUserId);
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const writeUserId = assertLedgerWriteUserId(scope);
  await assertContractsBookEnabled(writeUserId);
  const { start: windowStart, end: windowEnd } = contractScanWindow();

  return withHouseholdLedgerWrite(scope, async (db) => {
    // An import scans by itself: two scans at once would both miss the
    // other's suggestions and list every contract twice.
    await db.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`contracts-scan:${writeUserId}`}))`,
    );
    await reconcileLiveContractEvidence(db, writeUserId);
    const [bookings, existingRows] = await Promise.all([
      db
        .select({
          id: budgetTransactions.id,
          date: budgetTransactions.date,
          payee: budgetTransactions.payee,
          bankPayee: budgetTransactions.bankPayee,
          accountId: budgetTransactions.accountId,
          amount: budgetTransactions.amount,
          flow: budgetTransactions.flow,
          category: budgetTransactions.category,
          transferPairId: budgetTransactions.transferPairId,
          contractId: budgetTransactions.contractId,
        })
        .from(budgetTransactions)
        .where(
          and(
            eq(budgetTransactions.userId, writeUserId),
            gte(budgetTransactions.date, windowStart),
            lte(budgetTransactions.date, windowEnd),
          ),
        ),
      db
        .select({
          displayName: householdContracts.displayName,
          lastAmount: householdContracts.lastAmount,
          cadence: householdContracts.cadence,
          category: householdContracts.category,
          kind: householdContracts.kind,
          status: householdContracts.status,
          rejectKey: householdContracts.rejectKey,
        })
        .from(householdContracts)
        .where(eq(householdContracts.userId, writeUserId)),
    ]);
    const existing: ContractScanExistingCluster[] = existingRows.map((row) => {
      const kind = row.kind && isContractKind(row.kind) ? row.kind : null;
      const cadence = isContractCadence(row.cadence) ? row.cadence : "monthly";
      return {
        payee: visibleContractName(row.displayName, ""),
        cadence,
        medianAmount: budgetTxNum(row.lastAmount),
        utility: isUtilityContractCategory(row.category, kind),
        rejectKey: row.rejectKey,
        live: row.status !== "ended" && row.status !== "rejected",
      };
    });
    const rejectedKeys = new Set(
      existing
        .map((row) => row.rejectKey)
        .filter((key): key is string => Boolean(key)),
    );
    const revealedBookings = await revealContractBookingPayees(bookings);
    const suggestions = collapseSuggestionsByRejectKey(
      scanContractSuggestions({
        bookings: revealedBookings.map((row) => ({
          id: row.id,
          date: String(row.date),
          payee: row.payee ?? "",
          amount: budgetTxNum(row.amount) ?? 0,
          flow: row.flow === "income" ? "income" : "expense",
          category: row.category,
          transferPairId: row.transferPairId,
          contractId: row.contractId,
        })),
        rejectedKeys,
        existing,
        windowStart,
        windowEnd,
      }),
    );

    const created: HouseholdContractRow[] = [];
    for (const suggestion of suggestions) {
      if (
        existingClusterBlocksSuggestion(existing, {
          payee: suggestion.displayName,
          cadence: suggestion.cadence,
          medianAmount: suggestion.lastAmount,
          utility: isUtilityContractCategory(
            suggestion.category,
            suggestion.kindHint,
          ),
        })
      ) {
        continue;
      }
      if (!visibleContractName(suggestion.displayName, "")) continue;
      const row = await persistHouseholdContract(db, writeUserId, {
        displayName: suggestion.displayName,
        category: suggestion.category,
        lastAmount: suggestion.lastAmount,
        cadence: suggestion.cadence,
        source: "pattern",
        status: "suggested",
        kind: suggestion.kindHint,
        rejectKey: suggestion.rejectKey,
        evidenceTransactionIds: suggestion.evidenceTransactionIds,
        confidence: suggestion.confidence,
      });
      existing.push({
        payee: suggestion.displayName,
        cadence: suggestion.cadence,
        medianAmount: suggestion.lastAmount,
        utility: isUtilityContractCategory(
          suggestion.category,
          suggestion.kindHint,
        ),
        rejectKey: suggestion.rejectKey,
        live: true,
      });
      created.push({
        ...row,
        rejectKey: suggestion.rejectKey,
        confidence: suggestion.confidence,
        status: "suggested",
        source: "pattern",
      });
    }
    return {
      rows: created,
      summary: await readContractScanSummary(db, writeUserId),
    };
  });
}
