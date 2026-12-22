import type {
  BudgetCategoryPlanMeterTone,
  CategorySummaryRow,
} from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetCategoryBreakdown } from "@/lib/captain/budget/budget-shared";
import { BUDGET_FORECAST_SUBTOTAL_BAND_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import {
  type SavingsActualParts,
  type SavingsLineView,
  savingsCategoryLineView,
} from "@/lib/captain/budget/savings-shared";
import { cn } from "@/lib/utils";

export function savingsLineOf(
  row: Pick<
    BudgetCategoryBreakdown,
    "category" | "flow" | "planned" | "actual" | "variance" | "spentPct"
  >,
  parts: SavingsActualParts | null | undefined,
): SavingsLineView {
  return savingsCategoryLineView({
    category: row.category,
    flow: row.flow,
    planned: row.planned,
    storedActual: row.actual,
    storedVariance: row.variance,
    storedSpentPct: row.spentPct,
    parts,
  });
}

export function varianceClass(
  value: number,
  flow: CategorySummaryRow["flow"],
  /** No recorded Ist yet — keep Δ quiet (empty month / not logged). */
  actual = Number.NaN,
): string {
  if (value === 0) return "text-muted-foreground";
  if (Number.isFinite(actual) && actual === 0) {
    return "text-muted-foreground";
  }
  const bad = flow === "income" ? value < 0 : value > 0;
  return bad ? "text-[var(--captain-crimson)]" : "text-muted-foreground";
}

/** Ist paint — gold/crimson only when there is a non-zero amount. */
export function actualAmountClass(
  actual: number,
  flow: CategorySummaryRow["flow"],
): string {
  if (actual === 0) return "text-muted-foreground";
  if (flow === "income") return "text-[var(--captain-gold)]";
  return "text-foreground";
}

/** Summe footers — same weight, paired flow color (not gold vs white). */
export function sectionTotalActualClass(
  actual: number,
  flow: CategorySummaryRow["flow"],
): string {
  if (actual === 0) return "text-muted-foreground";
  if (flow === "income") return "text-[var(--captain-gold)]";
  return "text-[var(--captain-crimson)]";
}

/** Summe cells carry the hairline — tbody strips borders on the last tr. */
export const SECTION_TOTAL_CELL_CLASS = cn(
  BUDGET_FORECAST_SUBTOTAL_BAND_CLASS,
  "border-y border-border/25 bg-muted/10",
);

export function planMeterToneClass(tone: BudgetCategoryPlanMeterTone): string {
  if (tone === "over-income") return "bg-[var(--captain-gold)]";
  if (tone === "over-expense") return "bg-[var(--captain-crimson)]";
  return "bg-muted-foreground/40";
}
