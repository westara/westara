"use client";

import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef } from "react";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { BudgetAccountCashFlow } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import {
  type BudgetRefreshScope,
  createBudgetRefreshSequencer,
  fetchBudgetRefreshPayload,
  warnBudgetRefreshFailure,
} from "@/lib/captain/budget/budget-refresh-client-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export type BudgetTransactionsRefreshMeta = {
  hasMore: boolean;
  nextCursor: string | null;
  accountCashFlow?: BudgetAccountCashFlow | null;
  transferBookingCount?: number;
};

type UseBudgetRefreshOptions = {
  scope: BudgetRefreshScope;
  year?: number;
  month?: number;
  accountId?: string | null;
  onEntries: (rows: BudgetEntryRow[]) => void;
  onTransactions?: (
    rows: BudgetTransactionRow[],
    meta?: BudgetTransactionsRefreshMeta,
  ) => void;
};

export function useBudgetRefresh({
  scope,
  year,
  month,
  accountId,
  onEntries,
  onTransactions,
}: UseBudgetRefreshOptions) {
  const router = useRouter();
  const budgetCopy = useBudgetCopy();
  const sequencerRef = useRef(createBudgetRefreshSequencer());
  const period = useMemo(() => {
    if (year == null) return undefined;
    // month undefined = year-All (fetch all months in year)
    if (month === undefined) {
      return { year, accountId } as const;
    }
    return { year, month, accountId } as const;
  }, [accountId, year, month]);

  const refresh = useCallback(async () => {
    const sequencer = sequencerRef.current;
    return sequencer.run(async (requestId) => {
      try {
        const payload = await fetchBudgetRefreshPayload(scope, period);
        if (!sequencer.isLatest(requestId)) return;
        onEntries(payload.entries);
        if (payload.transactions && onTransactions) {
          onTransactions(payload.transactions, {
            hasMore: payload.transactionsHasMore ?? false,
            nextCursor: payload.transactionsCursor ?? null,
            accountCashFlow: payload.accountCashFlow,
            transferBookingCount: payload.transferBookingCount,
          });
        }
        router.refresh();
      } catch (error) {
        if (!sequencer.isLatest(requestId)) return;
        warnBudgetRefreshFailure(scope, error, period);
        toast.message(budgetCopy.toast.refreshFailed);
      }
    });
  }, [
    scope,
    period,
    onEntries,
    onTransactions,
    router,
    budgetCopy.toast.refreshFailed,
  ]);

  return refresh;
}
