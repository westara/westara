/**
 * Portemonnaie auto-category (cash_auto_category ON): an open ATM withdrawal
 * is booked as "Bargeld ausgegeben" right away, so the budget is right and
 * the wallet reads 0 for it. The cash_spent rest stays on the Offen list
 * (autoRest) so Aufteilen stays optional. A later run does not book it again.
 */
import {
  BUDGET_CASH_SPENT_CATEGORY,
  isBudgetAccountTransferCategory,
  isBudgetCashSpentCategory,
} from "@/lib/captain/budget/budget-categories-shared";

export type CashAutoBookLeg = {
  amount: number;
  category: string;
  notes: string | null;
};

export type CashAutoBookPart = {
  amount: number;
  category: string;
  notes: string | null;
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Split parts that close an open withdrawal: keep the user's own legs, and
 * book the open amount (plus any earlier cash_spent leg) as cash_spent. The
 * transfer remainder (the part that sat in the wallet) is dropped.
 * Returns null when nothing is open.
 */
export function planCashAutoBookParts(
  openAmount: number,
  existingLegs: readonly CashAutoBookLeg[],
): CashAutoBookPart[] | null {
  const open = round2(Math.abs(openAmount));
  if (!(open > 0)) return null;
  const own = existingLegs.filter(
    (leg) =>
      !isBudgetAccountTransferCategory(leg.category) &&
      !isBudgetCashSpentCategory(leg.category),
  );
  const earlierSpent = existingLegs
    .filter((leg) => isBudgetCashSpentCategory(leg.category))
    .reduce((sum, leg) => sum + Math.abs(leg.amount), 0);
  return [
    ...own.map((leg) => ({
      amount: round2(Math.abs(leg.amount)),
      category: leg.category,
      notes: leg.notes,
    })),
    {
      amount: round2(open + earlierSpent),
      category: BUDGET_CASH_SPENT_CATEGORY,
      notes: null,
    },
  ];
}
