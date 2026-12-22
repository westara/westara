import "server-only";

import {
  buildCfoPack,
  CFO_PACK_LOOKBACK_DAYS,
  type CfoPackOutput,
  cfoPackReferenceAsOf,
} from "@/lib/captain/ai/cfo-pack-shared";
import { computeTreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";
import { getBudgetRows } from "@/lib/captain/budget";
import { getNetWorthFleetRows } from "@/lib/captain/budget/budget-cash-fx-networth";
import {
  type BudgetEntryRow,
  filterBudgetByYearMonth,
} from "@/lib/captain/budget/budget-shared";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { budgetLookbackRange } from "@/lib/captain/budget/budget-transactions-map-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { listSavingsAccountRefs } from "@/lib/captain/budget/savings-accounts";
import type { SavingsAccountRef } from "@/lib/captain/budget/savings-shared";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export function buildCfoPackFromBudgetSnapshot(input: {
  period: { year: number; month: number };
  cashOnHand: number;
  budgetRows: BudgetEntryRow[];
  actuals: readonly Pick<
    BudgetTransactionRow,
    | "id"
    | "date"
    | "payee"
    | "flow"
    | "amount"
    | "category"
    | "importHash"
    | "bankPayee"
    | "accountId"
  >[];
  accounts?: readonly SavingsAccountRef[];
  /** Defaults to now; clamps as-of to today inside the current month. */
  today?: Date;
}): CfoPackOutput {
  const asOf = cfoPackReferenceAsOf(
    input.period.year,
    input.period.month,
    input.today,
  );
  const monthRows = filterBudgetByYearMonth(
    input.budgetRows,
    input.period.year,
    input.period.month,
  );
  const monthEnvelope = new Map<string, { planned: number; actual: number }>();
  for (const row of monthRows) {
    if (row.flow !== "expense") continue;
    const cur = monthEnvelope.get(row.category) ?? { planned: 0, actual: 0 };
    cur.planned += row.planned;
    cur.actual += row.actual;
    monthEnvelope.set(row.category, cur);
  }
  const allEnvelopeLines = [...monthEnvelope.entries()].map(
    ([category, totals]) => ({
      category,
      planned: totals.planned,
      actual: totals.actual,
    }),
  );

  return buildCfoPack({
    asOf,
    cashOnHand: input.cashOnHand,
    actuals: input.actuals.map((row) => ({
      id: row.id,
      date: row.date,
      payee: row.payee,
      flow: row.flow,
      amount: row.amount,
      category: row.category,
      importHash: row.importHash,
      bankPayee: row.bankPayee,
      accountId: row.accountId,
    })),
    envelopeLines: allEnvelopeLines,
    accounts: input.accounts,
  });
}

export async function getCfoPackSnapshot(
  userId: string,
  personFilter: HouseholdPersonFilter,
  period: { year: number; month: number },
  cashOnHandOverride?: number,
): Promise<CfoPackOutput> {
  const asOf = cfoPackReferenceAsOf(period.year, period.month);
  const lookback = budgetLookbackRange(asOf, CFO_PACK_LOOKBACK_DAYS);
  const [fleetRows, budgetRows, actuals, savingsAccounts] = await Promise.all([
    cashOnHandOverride != null && Number.isFinite(cashOnHandOverride)
      ? Promise.resolve([])
      : getNetWorthFleetRows(userId, personFilter),
    getBudgetRows(userId, personFilter),
    lookback
      ? getBudgetTransactions(
          userId,
          { from: lookback.from, toExclusive: lookback.toExclusive },
          personFilter,
        )
      : getBudgetTransactions(userId, period, personFilter),
    listSavingsAccountRefs(userId, personFilter),
  ]);
  const treasury = computeTreasuryBreakdown(fleetRows);
  return buildCfoPackFromBudgetSnapshot({
    period,
    cashOnHand:
      cashOnHandOverride != null && Number.isFinite(cashOnHandOverride)
        ? cashOnHandOverride
        : treasury.cashValue,
    budgetRows,
    actuals,
    accounts: savingsAccounts,
  });
}
