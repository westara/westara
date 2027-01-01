import "server-only";

import {
  and,
  asc,
  count,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNull,
  lte,
  max,
  min,
} from "drizzle-orm";

import { budgetTxNum } from "@/lib/captain/budget/budget-transactions-map-shared";
import { evidenceBookingsByContractIds } from "@/lib/captain/contracts/contracts-bookings";
import {
  assertContractsBookEnabled,
  assertContractsModule,
  ContractsGateError,
} from "@/lib/captain/contracts/contracts-gate";
import { mapContractRows } from "@/lib/captain/contracts/contracts-map";
import { readContractPriceChanges } from "@/lib/captain/contracts/contracts-price-change";
import {
  type ContractScanHistory,
  type ContractScanSummary,
  chargesLookRecurring,
  contractScanHistory,
  contractScanHistoryTooShort,
} from "@/lib/captain/contracts/contracts-scan-shared";
import {
  CONTRACT_CONFIRM_MAX,
  type HouseholdContractRow,
} from "@/lib/captain/contracts/contracts-shared";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import type { CaptainDb } from "@/lib/db/with-user";
import {
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

/** The days a scan reads, up to today. */
export function contractScanWindow(now = new Date()): {
  start: string;
  end: string;
} {
  const start = new Date(now);
  start.setUTCDate(start.getUTCDate() - 400);
  return {
    start: start.toISOString().slice(0, 10),
    end: now.toISOString().slice(0, 10),
  };
}

/**
 * Bookings too short to find a contract in. Null once the book holds any
 * contract (also a rejected one), without a bank file (a book kept by hand
 * is not told to import an older one), or with no booking that could be one.
 */
async function readTooShortHistory(
  db: CaptainDb,
  writeUserId: string,
): Promise<ContractScanHistory | null> {
  const [known] = await db
    .select({ id: householdContracts.id })
    .from(householdContracts)
    .where(eq(householdContracts.userId, writeUserId))
    .limit(1);
  if (known) return null;
  const window = contractScanWindow();
  const spans = await db
    .select({
      category: budgetTransactions.category,
      first: min(budgetTransactions.date),
      last: max(budgetTransactions.date),
      imported: count(budgetTransactions.importHash),
    })
    .from(budgetTransactions)
    .where(
      and(
        eq(budgetTransactions.userId, writeUserId),
        eq(budgetTransactions.flow, "expense"),
        gt(budgetTransactions.amount, "0"),
        isNull(budgetTransactions.transferPairId),
        isNull(budgetTransactions.contractId),
        gte(budgetTransactions.date, window.start),
        lte(budgetTransactions.date, window.end),
      ),
    )
    .groupBy(budgetTransactions.category);
  if (!spans.some((row) => row.imported > 0)) return null;
  const history = contractScanHistory(
    spans.flatMap((row) =>
      row.first && row.last
        ? [
            {
              category: row.category,
              first: String(row.first).slice(0, 10),
              last: String(row.last).slice(0, 10),
            },
          ]
        : [],
    ),
  );
  return history && contractScanHistoryTooShort(history) ? history : null;
}

/** Suggestions whose charges recur: the ones the captain is asked about. */
async function recurringSuggestionIds(
  db: CaptainDb,
  writeUserId: string,
): Promise<string[]> {
  const rows = await db
    .select({
      contractId: householdContracts.id,
      date: budgetTransactions.date,
      amount: budgetTransactions.amount,
    })
    .from(householdContracts)
    .innerJoin(
      budgetTransactions,
      eq(budgetTransactions.contractId, householdContracts.id),
    )
    .where(
      and(
        eq(householdContracts.userId, writeUserId),
        eq(householdContracts.status, "suggested"),
        eq(budgetTransactions.flow, "expense"),
      ),
    );
  const charges = new Map<string, { date: string; amount: number }[]>();
  for (const row of rows) {
    const list = charges.get(row.contractId) ?? [];
    list.push({ date: String(row.date), amount: budgetTxNum(row.amount) ?? 0 });
    charges.set(row.contractId, list);
  }
  const recurring = [...charges]
    .filter(([, list]) => chargesLookRecurring(list))
    .map(([id]) => id);
  if (recurring.length === 0) return recurring;
  // A new price of a contract is asked about on that contract, not here.
  const { priceSuggestionIds } = await readContractPriceChanges(
    db,
    writeUserId,
  );
  return recurring.filter((id) => !priceSuggestionIds.has(id));
}

/** For the scan's own transaction: what waits now, or why nothing can. */
export async function readContractScanSummary(
  db: CaptainDb,
  writeUserId: string,
): Promise<ContractScanSummary> {
  const waiting = (await recurringSuggestionIds(db, writeUserId)).length;
  return {
    waiting,
    tooShort: waiting > 0 ? null : await readTooShortHistory(db, writeUserId),
  };
}

export type ContractSuggestions = {
  /** Whose book this is: the only one this viewer may confirm in. */
  ownerId: string;
  rows: HouseholdContractRow[];
  tooShort: ContractScanHistory | null;
};

/**
 * Recurring suggestions this viewer can answer: the book new rows would go
 * to, never a partner's shown alongside (C3). Null with the module off or
 * read-only.
 */
export async function loadContractSuggestions(
  actorUserId: string,
  personFilter: HouseholdPersonFilter,
): Promise<ContractSuggestions | null> {
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const ownerId = scope.writeUserId;
  if (!ownerId || scope.isReadOnly) return null;
  try {
    await assertContractsModule(actorUserId);
    if (ownerId !== actorUserId) await assertContractsBookEnabled(ownerId);
  } catch (error) {
    if (error instanceof ContractsGateError) return null;
    throw error;
  }
  return withHouseholdLedgerDb(scope, async (db) => {
    const ids = await recurringSuggestionIds(db, ownerId);
    if (ids.length === 0) {
      return {
        ownerId,
        rows: [],
        tooShort: await readTooShortHistory(db, ownerId),
      };
    }
    const stored = await db
      .select()
      .from(householdContracts)
      .where(
        and(
          eq(householdContracts.userId, ownerId),
          eq(householdContracts.status, "suggested"),
          inArray(householdContracts.id, ids),
        ),
      )
      .orderBy(desc(householdContracts.lastAmount), asc(householdContracts.id))
      .limit(CONTRACT_CONFIRM_MAX);
    const evidence = await evidenceBookingsByContractIds(
      db,
      stored.map((row) => row.id),
    );
    return {
      ownerId,
      rows: await mapContractRows(stored, evidence),
      tooShort: null,
    };
  });
}
