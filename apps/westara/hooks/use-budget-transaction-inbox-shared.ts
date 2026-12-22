import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetOutboxDiscardedDetail } from "@/lib/captain/budget/budget-outbox-shared";
import type { BudgetSpendMonth } from "@/lib/captain/budget/budget-period-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type {
  BudgetCategoryScopedTransactions,
  BudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-shared";

export type YearPageAppendMeta = {
  hasMore: boolean;
  nextCursor: string | null;
};

export type UseBudgetTransactionInboxArgs = {
  initialRows: BudgetTransactionRow[];
  initialHasMore?: boolean;
  initialCursor?: string | null;
  initialCategoryScoped?: BudgetCategoryScopedTransactions | null;
  year: number;
  month: BudgetSpendMonth;
  categoryFilter?: string | null;
  accountId?: string | null;
  flowFilter?: CategorySummaryFlowFilter;
  offPlanOnly?: boolean;
  offPlanCategories?: ReadonlySet<string>;
  onEntriesChanged?: () => void;
  onYearPageAppend?: (
    extra: BudgetTransactionRow[],
    meta: YearPageAppendMeta,
  ) => void;
  budgetEntries?: BudgetEntryRow[];
};

const DISCARDED_ROW_UPDATED_AT = "1970-01-01T00:00:00.000Z";

/** Let the server seed replace a discarded offline edit (local updatedAt is newer). */
export function rowsYieldingDiscardedServer(
  rows: readonly BudgetTransactionRow[],
  discarded: ReadonlyMap<string, BudgetOutboxDiscardedDetail>,
): BudgetTransactionRow[] {
  if (discarded.size === 0) return rows as BudgetTransactionRow[];
  return rows.map((row) => {
    const server = discarded.get(row.id);
    if (!server) return row;
    const flow =
      server.flow === "income" || server.flow === "expense"
        ? server.flow
        : row.flow;
    return {
      ...row,
      payee: server.payee ?? row.payee,
      amount: server.amount ?? row.amount,
      category: server.category ?? row.category,
      flow,
      updatedAt: DISCARDED_ROW_UPDATED_AT,
    };
  });
}
