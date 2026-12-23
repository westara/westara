import "server-only";

import { and, inArray, max, sql } from "drizzle-orm";

import type { OverviewContractInput } from "@/lib/captain/ai/overview-insights-shared";
import {
  type ContractsNextDue,
  pickContractsNextDue,
  shouldShowCommittedTile,
  sumCommittedMonthly,
} from "@/lib/captain/contracts/contracts-committed-shared";
import {
  assertContractsFeature,
  getContractsEnabled,
} from "@/lib/captain/contracts/contracts-gate";
import {
  contractIsoDate,
  contractNum,
} from "@/lib/captain/contracts/contracts-map";
import {
  coerceStoredContractCadence,
  coerceStoredContractStatus,
  contractCountsTowardCommitted,
} from "@/lib/captain/contracts/contracts-shared";
import { contractNextDebitIso } from "@/lib/captain/contracts/contracts-table-shared";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { budgetTransactions, householdContracts } from "@/lib/db/domain-schema";
import {
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
} from "@/lib/household/ledger-scope";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export function convertOrOmit(
  amount: number | null,
  currency: string,
  base: string,
  rates: Map<string, number>,
): number | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  const code = currency.trim().toUpperCase() || base;
  if (code === base) return amount;
  const rate = rates.get(code);
  if (rate == null || !Number.isFinite(rate) || rate <= 0) return null;
  return amount * rate;
}

export type ContractsCommittedSnapshot = {
  monthly: number;
  show: boolean;
  /**
   * Same rows, category + amounts only, for the Übersicht subscriptions fact.
   * No names, payees or accounts.
   */
  overviewContracts: OverviewContractInput[];
  /**
   * The active contract debited next (on or after today), for the Haushalt
   * Verträge tile. No name here: the page reveals it only where it shows it.
   */
  nextDue?: ContractsNextDue | null;
};

export async function getContractsCommittedMonthly(
  actorUserId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  baseCurrency = "EUR",
  /** Profile-timezone today. Due dates are omitted when this is missing. */
  todayIso: string | null = null,
): Promise<ContractsCommittedSnapshot | null> {
  const enabled = await getContractsEnabled(actorUserId);
  if (!enabled) return null;
  try {
    await assertContractsFeature(actorUserId);
  } catch {
    return null;
  }
  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  if (scope.filterUserIds.length === 0) return null;

  const rows = await withHouseholdLedgerDb(scope, async (db) => {
    const contracts = await db
      .select({
        id: householdContracts.id,
        status: householdContracts.status,
        cadence: householdContracts.cadence,
        kind: householdContracts.kind,
        category: householdContracts.category,
        userId: householdContracts.userId,
        lastAmount: householdContracts.lastAmount,
        currency: householdContracts.currency,
        monthlyEquivalent: householdContracts.monthlyEquivalent,
        nextRenewal: householdContracts.nextRenewal,
      })
      .from(householdContracts)
      .where(
        ledgerUserIdPredicate(householdContracts.userId, scope.filterUserIds),
      );
    const ids = contracts.map((row) => row.id);
    const lastEvidenceById = new Map<string, string>();
    if (ids.length > 0) {
      const evidence = await db
        .select({
          contractId: budgetTransactions.contractId,
          lastDate: max(budgetTransactions.date),
        })
        .from(budgetTransactions)
        .where(
          and(
            inArray(budgetTransactions.contractId, ids),
            ledgerUserIdPredicate(
              budgetTransactions.userId,
              scope.filterUserIds,
            ),
            sql`${budgetTransactions.splitRole} is distinct from 'identity'`,
          ),
        )
        .groupBy(budgetTransactions.contractId);
      for (const row of evidence) {
        const day = contractIsoDate(row.lastDate);
        if (row.contractId && day) lastEvidenceById.set(row.contractId, day);
      }
    }
    return contracts.map((row) => ({
      ...row,
      lastEvidenceDate: lastEvidenceById.get(row.id) ?? null,
    }));
  });

  const currencies = new Set<string>([baseCurrency]);
  for (const row of rows) {
    currencies.add((row.currency ?? baseCurrency).trim().toUpperCase());
  }
  const rates = await getFxRatesToBase([...currencies], baseCurrency);

  const inputs = rows.map((row) => {
    const last = contractNum(row.lastAmount);
    const equiv = contractNum(row.monthlyEquivalent);
    const currency = (row.currency ?? baseCurrency).trim().toUpperCase();
    return {
      status: coerceStoredContractStatus(row.status),
      cadence: coerceStoredContractCadence(row.cadence),
      lastSeenBase: convertOrOmit(last, currency, baseCurrency, rates),
      monthlyEquivalentBase: convertOrOmit(
        equiv,
        currency,
        baseCurrency,
        rates,
      ),
    };
  });
  const today = todayIso?.slice(0, 10) ?? "";
  const overviewContracts: OverviewContractInput[] = inputs.map((input, i) => {
    const row = rows[i];
    const nextDueIso =
      today.length === 10 && row
        ? contractNextDebitIso(
            {
              cadence: input.cadence,
              nextRenewal: contractIsoDate(row.nextRenewal),
              evidenceBookings: row.lastEvidenceDate
                ? [
                    {
                      date: row.lastEvidenceDate,
                      amount: input.lastSeenBase ?? 0,
                    },
                  ]
                : [],
            },
            today,
          )
        : null;
    return {
      ...input,
      kind: row?.kind ?? null,
      category: row?.category ?? null,
      userId: row?.userId,
      nextDueIso,
    };
  });
  if (!shouldShowCommittedTile(true, inputs)) {
    return { monthly: 0, show: false, overviewContracts, nextDue: null };
  }
  const nextDue = pickContractsNextDue(
    overviewContracts.map((contract, i) => ({
      contractId: rows[i]?.id ?? "",
      countsTowardCommitted: contractCountsTowardCommitted(contract.status),
      amount: contract.lastSeenBase,
      dueIso: rows[i]?.id ? (contract.nextDueIso ?? null) : null,
    })),
  );
  return {
    monthly: sumCommittedMonthly(inputs),
    show: true,
    overviewContracts,
    nextDue,
  };
}
