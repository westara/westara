/** Display helpers for budget actual amounts — storage stays positive. */

import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

/** Expense actuals render as negative outflows; income stays positive. */
export function formatBudgetFlowActual(
  amount: number,
  flow: BudgetFlow,
  precise = true,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  if (flow === "expense") {
    if (amount === 0) {
      return formatMoney(0, currency, precise, formatLocale);
    }
    return formatSignedMoney(-Math.abs(amount), currency, formatLocale);
  }
  return formatMoney(amount, currency, precise, formatLocale);
}

/** Month-level expense totals (KPIs, charts). */
export function formatBudgetExpenseActual(
  amount: number,
  precise = true,
  formatLocale = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string {
  if (amount === 0) return formatMoney(0, currency, precise, formatLocale);
  return formatSignedMoney(-Math.abs(amount), currency, formatLocale);
}
