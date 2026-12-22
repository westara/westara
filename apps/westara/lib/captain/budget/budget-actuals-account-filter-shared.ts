/** Pure Actuals account-filter helpers — URL UUID + inbox/KPI scoping. */

import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { parseLogbookAccountIdsFromSearchParams } from "@/lib/captain/core/multi-filter-shared";

/** Parse `?accountId=` — single UUID or null (invalid / empty). */
export function parseBudgetSpendAccountId(
  raw: string | null | undefined,
): string | null {
  return parseLogbookAccountIdsFromSearchParams({ accountId: raw })[0] ?? null;
}

/**
 * Strip `?accountId=` when the param is present but is not a live Actuals host
 * (junk, empty, missing UUID, depot, or out of person scope).
 */
export function shouldStripBudgetSpendAccountIdQuery(
  raw: string | undefined,
  hasActualsHost: boolean,
): boolean {
  if (raw === undefined) return false;
  return !hasActualsHost;
}

/**
 * GET `/api/budget/transactions`: an Actuals `accountId` needs `year`.
 * Wallet history sets `unbounded` and keeps the one account, with no year.
 */
export function budgetTransactionsAccountIdRequiresYear(
  accountId: string | null,
  yearRaw: string | null,
  unbounded = false,
): boolean {
  if (unbounded && accountId) return false;
  return Boolean(accountId) && (yearRaw == null || yearRaw === "");
}

export function filterBudgetTransactionsByAccountId(
  rows: readonly BudgetTransactionRow[],
  accountId: string | null | undefined,
): BudgetTransactionRow[] {
  const id = parseBudgetSpendAccountId(accountId);
  if (!id) return [...rows];
  return rows.filter((row) => row.accountId === id);
}

export type BudgetAccountCashFlow = {
  incomeActual: number;
  expenseActual: number;
  netActual: number;
};

export function emptyBudgetAccountCashFlow(): BudgetAccountCashFlow {
  return { incomeActual: 0, expenseActual: 0, netActual: 0 };
}

export function parseBudgetAccountCashFlow(
  raw: unknown,
): BudgetAccountCashFlow | null {
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const incomeActual = Number(row.incomeActual);
  const expenseActual = Number(row.expenseActual);
  if (!Number.isFinite(incomeActual) || !Number.isFinite(expenseActual)) {
    return null;
  }
  const netActual =
    typeof row.netActual === "number" && Number.isFinite(row.netActual)
      ? row.netActual
      : incomeActual - expenseActual;
  return { incomeActual, expenseActual, netActual };
}

/**
 * Year-All Rein/Raus/Übrig: SQL SUM only. Never `summarizeTransactionsCashFlow`
 * of a capped inbox page (Load more would drift).
 */
export function yearAllScopedActualsCashFlow(
  sqlCashFlow: BudgetAccountCashFlow | null,
): BudgetAccountCashFlow | null {
  return sqlCashFlow;
}

/**
 * Rein / Raus / Übrig from loaded bookings — month-scoped (uncapped) only.
 * Year-All uses `getBudgetAccountCashFlow` (SQL SUM), not this helper.
 */
export function summarizeTransactionsCashFlow(
  rows: readonly Pick<BudgetTransactionRow, "flow" | "amount">[],
): BudgetAccountCashFlow {
  let incomeActual = 0;
  let expenseActual = 0;
  for (const row of rows) {
    const amount = Number.isFinite(row.amount) ? Math.abs(row.amount) : 0;
    if (row.flow === "income") incomeActual += amount;
    else if (row.flow === "expense") expenseActual += amount;
  }
  return {
    incomeActual,
    expenseActual,
    netActual: incomeActual - expenseActual,
  };
}
