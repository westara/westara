"use client";

import { CfoPackCards } from "@/components/captain/cfo/cfo-pack-cards";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";
import { ACTUALS_TOP_INCOME_KPI_ENABLED } from "@/lib/captain/budget/budget-ui-shared";

type BudgetActualsGravityKpisProps = {
  spendPack: CfoPackOutput;
  incomePack: CfoPackOutput;
  selectedCategory: string | null;
  selectedFlow: CategorySummaryFlowFilter;
  onJumpCategory: (category: string, flow: "income" | "expense") => void;
};

/** Actuals Top income / Top spend — jump to bookings filtered to that category. */
export function BudgetActualsGravityKpis({
  spendPack,
  incomePack,
  selectedCategory,
  selectedFlow,
  onJumpCategory,
}: BudgetActualsGravityKpisProps) {
  const budgetCopy = useBudgetCopy();
  const spend = budgetCopy.spendPage;
  const topSpend = spendPack.categoryGravity[0]?.category ?? null;
  const topIncome = ACTUALS_TOP_INCOME_KPI_ENABLED
    ? (incomePack.categoryGravity[0]?.category ?? null)
    : null;
  if (!topSpend && !topIncome) return null;

  return (
    <CfoPackCards
      pack={spendPack}
      incomePack={ACTUALS_TOP_INCOME_KPI_ENABLED ? incomePack : null}
      variant="actuals"
      copy={{
        runway: spend.kpiSavingsLabel,
        runwayHint: "",
        runwayEmpty: spend.need90Days,
        savings: spend.kpiSavingsLabel,
        savingsWindow30: spend.savingsWindow30,
        savingsWindow365: spend.savingsWindow365,
        gravity: spend.kpiGravityLabel,
        incomeGravity: spend.kpiIncomeGravityLabel,
        categoryLabel: budgetCopy.categoryLabel,
        need90Days: spend.need90Days,
        categorizeFirst: spend.categorizeFirst,
      }}
      onJumpSpend={
        topSpend ? () => onJumpCategory(topSpend, "expense") : undefined
      }
      onJumpIncome={
        topIncome ? () => onJumpCategory(topIncome, "income") : undefined
      }
      spendPressed={
        topSpend != null &&
        selectedCategory === topSpend &&
        selectedFlow === "expense"
      }
      incomePressed={
        topIncome != null &&
        selectedCategory === topIncome &&
        selectedFlow === "income"
      }
      spendJumpAria={
        topSpend
          ? spend.kpiGravityJumpAria(budgetCopy.categoryLabel(topSpend))
          : undefined
      }
      incomeJumpAria={
        topIncome
          ? spend.kpiIncomeGravityJumpAria(budgetCopy.categoryLabel(topIncome))
          : undefined
      }
    />
  );
}
