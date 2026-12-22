import "server-only";

import type { BridgeHouseholdCashSnapshot } from "@/lib/captain/bridge/bridge-household-cash-shared";
import type { TreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { getFleetAccountsForLedger } from "@/lib/captain/fleet";
import { pickPrimaryCashAccountForLogbook } from "@/lib/captain/logbook/logbook-create-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import {
  calendarPeriodInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";
import { getLogbookAccountCounts } from "@/lib/captain/reports/logbook";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

async function currentBudgetPeriodForUser(
  userId: string,
): Promise<{ year: number; month: number }> {
  try {
    const profile = await getCaptainProfile(userId);
    return calendarPeriodInTimeZone(
      profile.timezone?.trim() || DEFAULT_CAPTAIN_TIMEZONE,
    );
  } catch {
    return calendarPeriodInTimeZone(DEFAULT_CAPTAIN_TIMEZONE);
  }
}

function hasHouseholdActivity(
  rows: readonly BudgetEntryRow[],
  hasActuals: boolean,
): boolean {
  if (hasActuals) return true;
  return rows.some((row) => row.planned > 0 || row.actual > 0);
}

export type BridgeHouseholdCashBridgeSlice = {
  hasFleetData: boolean;
  treasury: Pick<
    TreasuryBreakdown,
    | "cashValue"
    | "cashPct"
    | "btcPct"
    | "xbtPct"
    | "equitiesPct"
    | "equitiesValue"
    | "btcValue"
    | "xbtValue"
  >;
};

export function buildBridgeHouseholdCashSnapshot(input: {
  year: number;
  month: number;
  bridge: BridgeHouseholdCashBridgeSlice;
  budgetRows: readonly BudgetEntryRow[];
  hasActuals: boolean;
  fleetAccounts: ReadonlyArray<{ id: string; accountType: string }>;
  accountCounts: Readonly<Record<string, number>>;
}): BridgeHouseholdCashSnapshot {
  const { year, month, bridge } = input;
  const primaryCash = pickPrimaryCashAccountForLogbook(
    input.fleetAccounts,
    input.accountCounts,
  );

  const cashOnHand = bridge.hasFleetData ? bridge.treasury.cashValue : 0;
  const envelope = bridge.hasFleetData
    ? computeBudgetEnvelopeSnapshot(
        cashOnHand,
        [...input.budgetRows],
        year,
        month,
      )
    : null;

  const cashSharePct = bridge.hasFleetData ? bridge.treasury.cashPct : 0;
  const investSharePct = bridge.hasFleetData
    ? bridge.treasury.btcPct +
      bridge.treasury.xbtPct +
      bridge.treasury.equitiesPct
    : 0;

  return {
    year,
    month,
    availableCash: envelope?.available ?? 0,
    cashOnHand,
    hasInvestments: hasInvestedHoldings(
      bridge.treasury.equitiesValue,
      bridge.treasury.btcValue + bridge.treasury.xbtValue,
    ),
    hasHousehold: hasHouseholdActivity(input.budgetRows, input.hasActuals),
    hasPortfolio: bridge.hasFleetData,
    cashSharePct,
    investSharePct,
    cashAccountId: primaryCash?.accountId ?? null,
    cashAccountTransactionCount: primaryCash?.transactionCount ?? 0,
  };
}

function hasInvestedHoldings(equitiesValue: number, btcValue: number): boolean {
  return equitiesValue + btcValue > 0;
}

/** Server snapshot for household cash / envelope data on Bridge. */
export async function getBridgeHouseholdCashSnapshot(
  userId: string,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  preload: {
    bridge: BridgeHouseholdCashBridgeSlice;
    budgetRows?: BudgetEntryRow[];
    hasActuals?: boolean;
    year?: number;
    month?: number;
  },
): Promise<BridgeHouseholdCashSnapshot> {
  const period =
    preload.year != null && preload.month != null
      ? { year: preload.year, month: preload.month }
      : await currentBudgetPeriodForUser(userId);

  const [rows, monthActuals, fleetAccounts, accountCounts] = await Promise.all([
    preload.budgetRows
      ? Promise.resolve(preload.budgetRows)
      : getBudgetRows(userId, personFilter),
    preload.hasActuals != null
      ? Promise.resolve([])
      : getBudgetTransactions(userId, period, personFilter),
    getFleetAccountsForLedger(userId, personFilter),
    getLogbookAccountCounts(userId, personFilter),
  ]);

  return buildBridgeHouseholdCashSnapshot({
    year: period.year,
    month: period.month,
    bridge: preload.bridge,
    budgetRows: rows,
    hasActuals: preload.hasActuals ?? monthActuals.length > 0,
    fleetAccounts,
    accountCounts,
  });
}
