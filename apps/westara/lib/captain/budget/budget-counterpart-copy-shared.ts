/**
 * Actuals counterpart labels — Empfänger is only true on spend.
 * Income uses Von / From; mixed views keep both.
 */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";

export type BudgetCounterpartLabels = {
  payee: string;
  payer: string;
  mixed: string;
};

export function budgetCounterpartColumnLabel(
  flow: CategorySummaryFlowFilter | BudgetFlow | undefined,
  labels: BudgetCounterpartLabels,
): string {
  if (flow === "income") return labels.payer;
  if (flow === "expense") return labels.payee;
  return labels.mixed;
}

/** Edit / create sheet — the open line has one flow. */
export function budgetCounterpartFieldLabel(
  flow: BudgetFlow | undefined,
  labels: Pick<BudgetCounterpartLabels, "payee" | "payer">,
): string {
  return flow === "income" ? labels.payer : labels.payee;
}
