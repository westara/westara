"use client";

import { useMemo, useSyncExternalStore } from "react";

import { CaptainChartIcon } from "@/components/captain/captain-chart-icon";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  readBudgetActualsTrendOpen,
  subscribeBudgetActualsTrendOpen,
  writeBudgetActualsTrendOpen,
} from "@/lib/captain/budget/budget-actuals-chart-fold-shared";
import type { BudgetTrendPoint } from "@/lib/captain/budget/budget-shared";
import { spendMonthStripBars } from "@/lib/captain/budget/budget-spend-hero-shared";
import { cn } from "@/lib/utils";

type BudgetSpendMonthStripProps = {
  series: readonly BudgetTrendPoint[];
  /** Months with plan lines or bookings in the viewed year. */
  monthsWithData: readonly number[];
  /** Viewed month. Null in the whole-year view. */
  activeMonth: number | null;
  onSelectMonth: (month: number) => void;
};

/**
 * Twelve spending bars under the answer. Each bar opens its month, so the
 * year picture doubles as period navigation. The full chart opens from the
 * icon on the right.
 */
export function BudgetSpendMonthStrip({
  series,
  monthsWithData,
  activeMonth,
  onSelectMonth,
}: BudgetSpendMonthStripProps) {
  const copy = useBudgetCopy();
  const spend = copy.spendPage;
  const summary = copy.categorySummary;
  const { money } = useFormatBaseMoney();
  const chartOpen = useSyncExternalStore(
    subscribeBudgetActualsTrendOpen,
    readBudgetActualsTrendOpen,
    () => BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  );
  const bars = useMemo(
    () => spendMonthStripBars(series, new Set(monthsWithData)),
    [monthsWithData, series],
  );
  if (bars.length === 0) return null;

  return (
    <div className="budget-spend-month-strip" data-budget-month-strip>
      <div className="budget-spend-month-strip__head">
        <span className="hidden min-w-0 flex-wrap items-center gap-x-3 gap-y-1 captain-type-meta text-muted-foreground md:flex">
          <span>{spend.monthStripLabel}</span>
          <span className="budget-spend-month-strip__key" aria-hidden>
            <span className="budget-spend-month-strip__key-item">
              <span className="budget-spend-month-strip__swatch budget-spend-month-strip__swatch--spent" />
              {spend.monthStripKeySpent}
            </span>
            <span className="budget-spend-month-strip__key-item">
              <span className="budget-spend-month-strip__swatch budget-spend-month-strip__swatch--plan" />
              {spend.monthStripKeyPlan}
            </span>
            <span className="budget-spend-month-strip__key-item">
              <span className="budget-spend-month-strip__swatch budget-spend-month-strip__swatch--over" />
              {spend.monthStripKeyOver}
            </span>
          </span>
        </span>
        <button
          type="button"
          className={cn(
            "budget-spend-month-strip__chart captain-touch captain-focus-ring",
            chartOpen && "budget-spend-month-strip__chart--open",
          )}
          aria-expanded={chartOpen}
          aria-label={summary.trendToggleAria}
          title={chartOpen ? summary.hideTrend : summary.showTrend}
          onClick={() => writeBudgetActualsTrendOpen(!chartOpen)}
        >
          <CaptainChartIcon className="size-4" />
        </button>
      </div>
      <fieldset className="budget-spend-month-strip__bars m-0 min-w-0 border-0 p-0">
        <legend className="sr-only">{spend.monthStripLabel}</legend>
        {bars.map((bar) => {
          const active = bar.month === activeMonth;
          const base =
            bar.planPct == null
              ? bar.heightPct
              : Math.min(bar.heightPct, bar.planPct);
          const over =
            bar.overPlan && bar.planPct != null
              ? Math.max(0, bar.heightPct - bar.planPct)
              : 0;
          const aria =
            bar.planned > 0
              ? spend.monthStripBarPlanAria(
                  bar.label,
                  money(bar.actual),
                  money(bar.planned),
                )
              : spend.monthStripBarAria(bar.label, money(bar.actual));
          return (
            <button
              key={bar.month}
              type="button"
              className={cn(
                "budget-spend-month-strip__col captain-focus-ring",
                active && "budget-spend-month-strip__col--active",
              )}
              disabled={!bar.hasData}
              aria-pressed={active}
              aria-label={aria}
              title={aria}
              data-budget-strip-month={bar.month}
              onClick={() => {
                if (!active) onSelectMonth(bar.month);
              }}
            >
              <span className="budget-spend-month-strip__track" aria-hidden>
                {bar.planPct != null ? (
                  <span
                    className="budget-spend-month-strip__plan"
                    style={{ height: `${bar.planPct}%` }}
                  />
                ) : null}
                {base > 0 ? (
                  <span
                    className="budget-spend-month-strip__fill"
                    style={{ height: `${base}%` }}
                  />
                ) : null}
                {over > 0 && bar.planPct != null ? (
                  <span
                    className="budget-spend-month-strip__over"
                    style={{ bottom: `${bar.planPct}%`, height: `${over}%` }}
                  />
                ) : null}
              </span>
              <span className="budget-spend-month-strip__label" aria-hidden>
                <span className="budget-spend-month-strip__initial">
                  {bar.label.slice(0, 1)}
                </span>
                <span className="budget-spend-month-strip__short">
                  {bar.label}
                </span>
              </span>
            </button>
          );
        })}
      </fieldset>
    </div>
  );
}
