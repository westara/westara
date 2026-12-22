"use client";

import { BudgetActualsFlowKpi } from "@/components/captain/budget/budget-actuals-flow-kpi";
import { BudgetActualsGravityKpis } from "@/components/captain/budget/budget-actuals-gravity-kpis";
import { KpiCard } from "@/components/captain/kpi-card";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { CfoPackOutput } from "@/lib/captain/ai/cfo-pack-shared";
import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";
import type { BudgetMonthCashFlow } from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_KPI_CARD_CLASS,
  BUDGET_KPI_ZERO_VALUE_CLASS,
  budgetActualsNetValueClass,
} from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetActualsCashflowSectionProps = {
  year: number;
  yearAll: boolean;
  viewedMonth: number | null;
  cashFlow: BudgetMonthCashFlow;
  extraGravityKpis: number;
  categoryFlowFilter: CategorySummaryFlowFilter;
  scopedAccountId: string | null;
  activityCategoryFilter: string | null;
  spendGravityPack: CfoPackOutput;
  incomeGravityPack: CfoPackOutput;
  onJumpFlow: (flow: "income" | "expense") => void;
  onJumpCategory: (category: string, flow: "income" | "expense") => void;
};

/** Desktop Actuals Rein / Raus / Übrig strip (+ optional gravity tiles). */
export function BudgetActualsCashflowSection({
  year,
  yearAll,
  viewedMonth,
  cashFlow,
  extraGravityKpis,
  categoryFlowFilter,
  scopedAccountId,
  activityCategoryFilter,
  spendGravityPack,
  incomeGravityPack,
  onJumpFlow,
  onJumpCategory,
}: BudgetActualsCashflowSectionProps) {
  const budgetCopy = useBudgetCopy();
  const spend = budgetCopy.spendPage;
  const { signed, expenseActual, formatLocale } = useFormatBaseMoney();

  return (
    <section
      className="captain-desktop-only min-w-0 space-y-2.5"
      aria-labelledby="budget-spend-cashflow-heading"
    >
      <p className="bridge-section-label" id="budget-spend-cashflow-heading">
        {spend.cashflowHeading(
          yearAll
            ? String(year)
            : new Date(year, (viewedMonth ?? 1) - 1, 1).toLocaleString(
                formatLocale,
                { month: "long" },
              ),
        )}
      </p>
      <div
        className={cn(
          "captain-kpi-scroll gap-3 sm:gap-3.5 lg:gap-4",
          extraGravityKpis === 0
            ? "captain-kpi-cols-3"
            : extraGravityKpis === 2
              ? "captain-kpi-cols-5"
              : null,
        )}
      >
        <BudgetActualsFlowKpi
          label={yearAll ? spend.kpiIncomeLabelYear : spend.kpiIncomeLabel}
          value={signed(cashFlow.incomeActual)}
          accent={cashFlow.incomeActual !== 0}
          valueClassName={
            cashFlow.incomeActual === 0
              ? BUDGET_KPI_ZERO_VALUE_CLASS
              : undefined
          }
          pressed={!scopedAccountId && categoryFlowFilter === "income"}
          ariaLabel={spend.kpiIncomeJumpAria}
          onJump={() => onJumpFlow("income")}
        />
        <BudgetActualsFlowKpi
          label={yearAll ? spend.kpiSpentLabelYear : spend.kpiSpentLabel}
          value={expenseActual(cashFlow.expenseActual)}
          valueClassName={
            cashFlow.expenseActual === 0
              ? BUDGET_KPI_ZERO_VALUE_CLASS
              : "text-[var(--captain-crimson)]"
          }
          pressed={!scopedAccountId && categoryFlowFilter === "expense"}
          ariaLabel={spend.kpiSpentJumpAria}
          onJump={() => onJumpFlow("expense")}
        />
        <KpiCard
          label={spend.kpiNetLabel}
          value={signed(cashFlow.netActual)}
          hint={budgetCopy.spendKpi.netCashFlow}
          valueClassName={budgetActualsNetValueClass(cashFlow.netActual)}
          accent={cashFlow.netActual !== 0 && cashFlow.netVariance !== 0}
          density="bridge"
          className={BUDGET_KPI_CARD_CLASS}
        />
        {extraGravityKpis > 0 ? (
          <BudgetActualsGravityKpis
            spendPack={spendGravityPack}
            incomePack={incomeGravityPack}
            selectedCategory={activityCategoryFilter}
            selectedFlow={categoryFlowFilter}
            onJumpCategory={onJumpCategory}
          />
        ) : null}
      </div>
    </section>
  );
}
