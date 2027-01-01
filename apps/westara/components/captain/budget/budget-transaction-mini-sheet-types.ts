import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";

export type BudgetTransactionMiniSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  year: number;
  month: number;
  transaction?: BudgetTransactionRow | null;
  defaultFlow?: BudgetFlow;
  /** Prefill host when Actuals is scoped to one account. */
  defaultAccountId?: string | null;
  /** Optional list of current budget entries (for the year) to detect multiple plan lines for a category and show guidance. */
  budgetEntries?: BudgetEntryRow[];
  onOpenChange: (open: boolean) => void;
  onSaved: (
    row: BudgetTransactionRow,
    group?: { legs: readonly BudgetTransactionRow[] },
  ) => void;
  onDeleted?: (id: string) => void;
  /** Called for explicit delete from edit mode (parent handles undo/outbox/toast) */
  onDelete?: (transaction: BudgetTransactionRow) => void;
  /** Refresh Actuals after Merken rewrites other bookings in the window. */
  onActualsChanged?: () => void;
};
