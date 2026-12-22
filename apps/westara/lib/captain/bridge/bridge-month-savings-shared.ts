/**
 * Haushalt dashboard: the month's savings rate (2026-12-20).
 * (income − spending) / income, as percent points. „Monat im Blick“ shows
 * it in neutral ink, never green or red (green is kept for „Luft im Plan“).
 */

export type BridgeMonthSavingsRate = {
  /** Savings rate in percent points (44 = 44 %); negative when spending exceeds income. */
  ratePct: number;
  /** `growth` only for a positive rate. */
  tone: "growth" | "neutral";
  /** Unsigned income and spending the rate is built from. */
  income: number;
  expense: number;
};

function magnitude(value: number): number {
  return Number.isFinite(value) ? Math.abs(value) : 0;
}

/**
 * Null without income: a rate of nothing is not a fact, so the card hides.
 */
export function bridgeMonthSavingsRate(input: {
  incomeActual: number;
  expenseActual: number;
}): BridgeMonthSavingsRate | null {
  const income = magnitude(input.incomeActual);
  if (income <= 0) return null;
  const expense = magnitude(input.expenseActual);
  const ratePct = ((income - expense) / income) * 100;
  return {
    ratePct,
    tone: ratePct > 0 ? "growth" : "neutral",
    income,
    expense,
  };
}
