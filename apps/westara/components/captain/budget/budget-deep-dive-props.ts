import type { Expense90dFact } from "@/lib/captain/ai/expense-90d-audit-shared";
import type { BudgetAccountCashFlow } from "@/lib/captain/budget/budget-actuals-account-filter-shared";
import type { BudgetCompanionAudit } from "@/lib/captain/budget/budget-companion-nudges-shared";
import type { BudgetReconcileAccountHints } from "@/lib/captain/budget/budget-reconcile-shared";
import type {
  BudgetEntryRow,
  BudgetYearSummary,
} from "@/lib/captain/budget/budget-shared";
import type { AccountStatementRow } from "@/lib/captain/budget/budget-statement-shared";
import type {
  BudgetCategoryScopedTransactions,
  BudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-shared";
import type { SavingsAccountRef } from "@/lib/captain/budget/savings-shared";

export type BudgetSpendProps = {
  initialRows: BudgetEntryRow[];
  initialTransactions: BudgetTransactionRow[];
  /** SSR AIS flag — Istwerte ⋯ Bank verbinden must not wait on a client fetch. */
  openBankingConfigured?: boolean;
  /** Year-All only — more server pages available. */
  initialTransactionsHasMore?: boolean;
  initialTransactionsCursor?: string | null;
  /**
   * SSR seed for Year-All + `?category=` — full-year category page so the
   * inbox is not empty while the newest-N period list excludes older months.
   */
  initialCategoryScoped?: BudgetCategoryScopedTransactions | null;
  /** Recent account_statements for Statement check trust chip. */
  initialStatements?: AccountStatementRow[];
  years: BudgetYearSummary[];
  /** Hub jump — Istwerte for one cash/`other` account. */
  accountFilter?: { id: string; name: string } | null;
  /** Uncapped Rein/Raus for the scoped host (not the paged inbox). */
  initialAccountCashFlow?: BudgetAccountCashFlow | null;
  /** Kontotransfer bookings in the period. Year-All is the full count. */
  initialTransferBookingCount?: number;
  shell: {
    eyebrow: string;
    title: string;
    titleCompact?: string;
  };
  expense90dFacts?: readonly Expense90dFact[];
  companionAudit?: BudgetCompanionAudit | null;
  /** Includes inactive accounts so an old Sparkonto still counts. */
  savingsAccounts?: readonly SavingsAccountRef[];
  accountReconcileHints?: BudgetReconcileAccountHints | null;
  /** Profile IANA time zone; period progress and "today" follow it. */
  timeZone?: string | null;
};
