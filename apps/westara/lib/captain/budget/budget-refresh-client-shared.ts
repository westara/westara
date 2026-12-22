/** Client-safe budget table refresh — shared fetch + in-flight sequencing. */

import type { BudgetAccountCashFlow } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import { fetchBudgetEntriesClient } from "@/lib/captain/budget/budget-entries-client-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import { fetchBudgetTransactionsPage } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { createRefreshSequencer } from "@/lib/captain/core/refresh-client-shared";
import { logger } from "@/lib/logger";

export type BudgetRefreshScope = "forecast" | "spend";

export type BudgetRefreshPeriod = {
  year: number;
  /** Omit for year-All Actuals (all months in `year`). */
  month?: number;
  /** Cash/`other` host — keep Istwerte scoped on refresh. */
  accountId?: string | null;
};

export type BudgetRefreshPayload = {
  entries: BudgetEntryRow[];
  transactions?: BudgetTransactionRow[];
  /** Year-All first page meta — inbox can offer Load more again. */
  transactionsHasMore?: boolean;
  transactionsCursor?: string | null;
  accountCashFlow?: BudgetAccountCashFlow | null;
  /** Year-All Kontotransfer count. Month lists omit it and count rows. */
  transferBookingCount?: number;
};

export function warnBudgetRefreshFailure(
  scope: BudgetRefreshScope,
  error: unknown,
  period?: BudgetRefreshPeriod,
): void {
  if (process.env.NODE_ENV === "production") return;
  logger.warn("budget.refresh_failed", {
    scope,
    year: period?.year,
    month: period?.month,
    err: error,
  });
}

export async function fetchBudgetRefreshPayload(
  scope: BudgetRefreshScope,
  period?: BudgetRefreshPeriod,
): Promise<BudgetRefreshPayload> {
  if (scope === "forecast") {
    return { entries: await fetchBudgetEntriesClient() };
  }
  if (!period?.year) {
    throw new Error("Spend refresh requires year.");
  }
  if (period.month != null) {
    const [entries, txPage] = await Promise.all([
      fetchBudgetEntriesClient(),
      fetchBudgetTransactionsPage({
        year: period.year,
        month: period.month,
        accountId: period.accountId,
      }),
    ]);
    return {
      entries,
      transactions: txPage.rows,
      transactionsHasMore: false,
      transactionsCursor: null,
      accountCashFlow: txPage.cashFlow,
    };
  }

  const [entries, txPage] = await Promise.all([
    fetchBudgetEntriesClient(),
    fetchBudgetTransactionsPage({
      year: period.year,
      accountId: period.accountId,
    }),
  ]);
  return {
    entries,
    transactions: txPage.rows,
    transactionsHasMore: txPage.hasMore,
    transactionsCursor: txPage.nextCursor,
    accountCashFlow: txPage.cashFlow,
    transferBookingCount: txPage.transferBookingCount,
  };
}

export const createBudgetRefreshSequencer = createRefreshSequencer;
