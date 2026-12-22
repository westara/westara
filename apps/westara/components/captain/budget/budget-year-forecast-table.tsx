"use client";

import { Sigma } from "lucide-react";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import { BudgetSectionHelp } from "@/components/captain/budget/budget-field-help";
import {
  BudgetForecastMonthHeader,
  forecastMonthHeadClassName,
} from "@/components/captain/budget/budget-forecast-month-header";
import { ForecastNetTooltipPanel } from "@/components/captain/budget/budget-forecast-tooltip";
import { BudgetForecastViewFlip } from "@/components/captain/budget/budget-forecast-view-flip";
import {
  monthBodyClassName,
  netSurplusAmountClass,
} from "@/components/captain/budget/budget-year-forecast-classes";
import { BudgetYearForecastMobile } from "@/components/captain/budget/budget-year-forecast-mobile";
import {
  ForecastFlowBand,
  renderExpenseBlock,
  renderIncomeBlock,
} from "@/components/captain/budget/budget-year-forecast-sections";
import {
  BUDGET_SHOW_SUBTOTALS_DEFAULT,
  readBudgetShowSubtotals,
  subscribeBudgetShowSubtotals,
  writeBudgetShowSubtotals,
} from "@/components/captain/budget/budget-year-forecast-subtotals";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  buildNetSurplusTooltip,
  type ForecastActiveCell,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import { sumMonthTotalsForMonths } from "@/lib/captain/budget/budget-forecast-view-shared";
import type {
  YearForecastLine,
  YearForecastTable,
} from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FORECAST_MONEY_PAD_CLASS,
  BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
  BUDGET_FORECAST_TRAILING_CELL_CLASS,
  BUDGET_FORECAST_TRAILING_HEADER_CLASS,
  BUDGET_PANEL_CLASS,
  BUDGET_TABLE_SHELL_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

export type BudgetYearForecastTableProps = {
  forecast: YearForecastTable;
  view: BudgetForecastView;
  visibleMonths: number[];
  highlightMonth?: number;
  showNowBand: boolean;
  /** Focus view only — localized period for the panel title (e.g. Jul–Sep 2026). */
  focusPeriodLabel?: string;
  activeCell?: ForecastActiveCell | null;
  onSelectCell?: (
    flow: BudgetFlow,
    line: YearForecastLine,
    month: number,
  ) => void;
  onToggleView?: (view: BudgetForecastView) => void;
  loggedMonthsInYear?: number;
  showBuildPlanHint?: boolean;
  onOpenBuildPlan?: () => void;
  onRemoveLine?: (
    flow: BudgetFlow,
    line: YearForecastLine,
    deleted: number,
  ) => void;
  onReclassifyLine?: (line: YearForecastLine) => void;
  personNames?: Record<string, string>;
  showPersonLabels?: boolean;
};

export function BudgetYearForecastTable({
  forecast,
  view,
  visibleMonths,
  highlightMonth,
  showNowBand,
  focusPeriodLabel,
  activeCell,
  onSelectCell,
  onToggleView,
  loggedMonthsInYear = 0,
  showBuildPlanHint = false,
  onOpenBuildPlan,
  onRemoveLine,
  onReclassifyLine,
  personNames,
  showPersonLabels,
}: BudgetYearForecastTableProps) {
  const budgetCopy = useBudgetCopy();
  const { signed } = useFormatBaseMoney();
  const gridCopy = budgetCopy.forecastGrid;

  const hasLines =
    forecast.income.fixed.length +
      forecast.income.variable.length +
      forecast.income.oneTime.length +
      forecast.expense.fixed.length +
      forecast.expense.variable.length +
      forecast.expense.oneTime.length >
    0;

  const isFocusView = view === "focus";
  const panelTitle = isFocusView
    ? gridCopy.nearTermPlan(focusPeriodLabel?.trim() || String(forecast.year))
    : gridCopy.yearForecast(forecast.year);

  // localStorage preference — must use useSyncExternalStore so SSR/hydration
  // share getServerSnapshot and never disagree with the client first paint.
  const showSubtotals = useSyncExternalStore(
    subscribeBudgetShowSubtotals,
    readBudgetShowSubtotals,
    () => BUDGET_SHOW_SUBTOTALS_DEFAULT,
  );

  const handleToggleSubtotals = useCallback(() => {
    writeBudgetShowSubtotals(!showSubtotals);
  }, [showSubtotals]);

  const trailingLabel = budgetCopy.forecastTrailingColumnLabel(
    view,
    visibleMonths.length,
  );
  const trailingAria = budgetCopy.forecastTrailingColumnAria(
    view,
    visibleMonths.length,
  );
  const trailingNet =
    view === "year"
      ? forecast.netAnnual
      : sumMonthTotalsForMonths(forecast.netMonthTotals, visibleMonths);
  const flowBandColSpan = visibleMonths.length + 1 + (showSubtotals ? 1 : 0);
  const hasIncomeLines =
    forecast.income.fixed.length +
      forecast.income.variable.length +
      forecast.income.oneTime.length >
    0;
  const hasExpenseLines =
    forecast.expense.fixed.length +
      forecast.expense.variable.length +
      forecast.expense.oneTime.length >
    0;

  useEffect(() => {
    if (!showNowBand || highlightMonth == null || view !== "year") return;
    const section = document.getElementById("budget-year-forecast");
    if (!(section instanceof HTMLElement)) return;
    const scroller = section.querySelector("[data-slot=table-container]");
    const now = section.querySelector(
      `[data-forecast-month="${highlightMonth}"]`,
    );
    if (!(scroller instanceof HTMLElement) || !(now instanceof HTMLElement)) {
      return;
    }
    const sticky = section?.querySelector("thead th.sticky");
    const stickyWidth = sticky instanceof HTMLElement ? sticky.offsetWidth : 0;
    const bringNowIntoView = () => {
      const scrollerRect = scroller.getBoundingClientRect();
      const nowRect = now.getBoundingClientRect();
      const overflowRight = nowRect.right - (scrollerRect.right - 12);
      if (overflowRight > 0) scroller.scrollLeft += overflowRight;
    };
    const hideSlicedMonth = () => {
      const scrollerRect = scroller.getBoundingClientRect();
      const stickyRight = scrollerRect.left + stickyWidth;
      const heads = section.querySelectorAll("[data-forecast-month]");
      for (const head of heads) {
        if (!(head instanceof HTMLElement)) continue;
        const rect = head.getBoundingClientRect();
        const sliced =
          rect.left < stickyRight - 1 && rect.right > stickyRight + 1;
        if (!sliced) continue;
        scroller.scrollLeft += rect.right - stickyRight;
        return;
      }
    };
    bringNowIntoView();
    hideSlicedMonth();
  }, [showNowBand, highlightMonth, view]);

  return (
    <section id="budget-year-forecast" className={BUDGET_PANEL_CLASS}>
      <div className="mb-4 flex items-start justify-between gap-3">
        <p className="bridge-section-label min-w-0 text-pretty">{panelTitle}</p>
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-x-2 gap-y-1">
          {hasLines && onToggleView ? (
            <BudgetForecastViewFlip view={view} onToggle={onToggleView} />
          ) : null}
          {hasLines ? (
            <button
              type="button"
              onClick={handleToggleSubtotals}
              className={cn(
                "captain-focus-ring captain-touch inline-flex min-h-11 shrink-0 items-center gap-1 rounded-sm px-1 captain-type-meta font-medium transition-colors md:min-h-0 md:py-0.5",
                "text-muted-foreground/80 hover:text-foreground hover:underline hover:decoration-muted-foreground/35 hover:underline-offset-2",
                showSubtotals && "text-foreground",
              )}
              aria-label={
                showSubtotals
                  ? gridCopy.subtotalsToggle.hideAria
                  : gridCopy.subtotalsToggle.showAria
              }
              aria-pressed={showSubtotals}
              title={
                showSubtotals
                  ? gridCopy.subtotalsToggle.hideTitle
                  : gridCopy.subtotalsToggle.showTitle
              }
            >
              <Sigma
                className={cn("size-3.5", !showSubtotals && "opacity-55")}
                aria-hidden
              />
            </button>
          ) : null}
        </div>
      </div>

      {!hasLines ? (
        <div className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {showBuildPlanHint
              ? gridCopy.emptyBuildPlan(loggedMonthsInYear, forecast.year)
              : gridCopy.emptyNoLines(forecast.year)}
          </p>
          {showBuildPlanHint && onOpenBuildPlan ? (
            <Button
              variant="gold"
              type="button"
              size="sm"
              className="h-10 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
              onClick={onOpenBuildPlan}
            >
              {gridCopy.buildYearPlan}
            </Button>
          ) : null}
        </div>
      ) : (
        <>
          <BudgetYearForecastMobile
            forecast={forecast}
            view={view}
            visibleMonths={visibleMonths}
            highlightMonth={highlightMonth}
            showNowBand={showNowBand}
            activeCell={activeCell}
            onSelectCell={onSelectCell}
            onRemoveLine={onRemoveLine}
            personNames={personNames}
            showPersonLabels={showPersonLabels}
            showPeriodTotal={showSubtotals}
          />

          <TooltipProvider delay={200}>
            <div
              className={cn(
                BUDGET_TABLE_SHELL_CLASS,
                "captain-desktop-only captain-scroll-hint",
                isFocusView && "max-w-3xl",
              )}
            >
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent border-b border-border/20">
                    <TableHead className="captain-type-label sticky left-0 z-[2] min-w-[12rem] bg-background py-1 font-medium text-muted-foreground shadow-[8px_0_0_var(--background)]">
                      {gridCopy.category}
                    </TableHead>
                    {visibleMonths.map((month) => (
                      <TableHead
                        key={month}
                        data-forecast-month={month}
                        className={forecastMonthHeadClassName(
                          month,
                          highlightMonth,
                          showNowBand,
                          isFocusView,
                        )}
                      >
                        <BudgetForecastMonthHeader
                          month={month}
                          highlightMonth={highlightMonth}
                          showNowBand={showNowBand}
                          nowLabel={gridCopy.now}
                        />
                      </TableHead>
                    ))}
                    {showSubtotals ? (
                      <TableHead
                        className={BUDGET_FORECAST_TRAILING_HEADER_CLASS}
                        aria-label={trailingAria}
                        title={trailingAria}
                      >
                        {trailingLabel}
                      </TableHead>
                    ) : null}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {hasIncomeLines ? (
                    <ForecastFlowBand
                      label={gridCopy.sections.income}
                      colSpan={flowBandColSpan}
                      flow="income"
                    />
                  ) : null}
                  {renderIncomeBlock(
                    forecast.income,
                    forecast.year,
                    view,
                    visibleMonths,
                    highlightMonth,
                    showNowBand,
                    gridCopy.sections,
                    budgetCopy.forecastSectionHelp,
                    gridCopy.subtotal,
                    gridCopy.trailing.total,
                    activeCell,
                    onSelectCell,
                    onRemoveLine,
                    onReclassifyLine,
                    showSubtotals,
                    personNames,
                    showPersonLabels,
                  )}
                  {hasExpenseLines ? (
                    <ForecastFlowBand
                      label={gridCopy.sections.expenses}
                      colSpan={flowBandColSpan}
                      flow="expense"
                      leadIn={hasIncomeLines}
                    />
                  ) : null}
                  {renderExpenseBlock(
                    forecast.expense,
                    forecast.year,
                    view,
                    visibleMonths,
                    highlightMonth,
                    showNowBand,
                    gridCopy.sections,
                    budgetCopy.forecastSectionHelp,
                    gridCopy.subtotal,
                    gridCopy.trailing.total,
                    activeCell,
                    onSelectCell,
                    onRemoveLine,
                    onReclassifyLine,
                    showSubtotals,
                    personNames,
                    showPersonLabels,
                  )}
                  <TableRow className="hover:bg-transparent border-t-2 border-border/40">
                    <TableCell className="sticky left-0 z-[1] bg-background py-1.5 font-medium text-foreground shadow-[8px_0_0_var(--background)]">
                      <BudgetSectionHelp
                        title={gridCopy.netSurplus}
                        help={gridCopy.netSurplusHelp}
                      />
                    </TableCell>
                    {visibleMonths.map((month) => {
                      const income = forecast.income.monthTotals[month] ?? 0;
                      const expense = forecast.expense.monthTotals[month] ?? 0;
                      const net = forecast.netMonthTotals[month] ?? 0;
                      const tooltip = buildNetSurplusTooltip({
                        year: forecast.year,
                        month,
                        income,
                        expense,
                        net,
                        copy: budgetCopy.forecastCell,
                      });
                      const isNow = showNowBand && highlightMonth === month;
                      const quietMonth =
                        showNowBand && highlightMonth != null && !isNow;
                      return (
                        <TableCell
                          key={month}
                          className={monthBodyClassName(
                            month,
                            highlightMonth,
                            showNowBand,
                            isFocusView,
                          )}
                        >
                          <Tooltip>
                            <TooltipTrigger
                              type="button"
                              className={cn(
                                "flex min-h-8 w-full items-center justify-end rounded-sm font-mono text-sm font-semibold tabular-nums tracking-tight",
                                BUDGET_FORECAST_MONEY_PAD_CLASS,
                                quietMonth
                                  ? "font-normal text-muted-foreground/70"
                                  : netSurplusAmountClass(net),
                                "cursor-help hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
                              )}
                              aria-label={budgetCopy.forecastTooltip.netAria(
                                tooltip.period,
                                signed(net),
                              )}
                            >
                              <span className="block w-full text-right">
                                {net !== 0 ? (
                                  <FormattedAmount text={signed(net)} />
                                ) : (
                                  "—"
                                )}
                              </span>
                            </TooltipTrigger>
                            <ForecastNetTooltipPanel model={tooltip} />
                          </Tooltip>
                        </TableCell>
                      );
                    })}
                    {showSubtotals ? (
                      <TableCell
                        className={BUDGET_FORECAST_TRAILING_CELL_CLASS}
                      >
                        <span
                          className={cn(
                            BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
                            BUDGET_FORECAST_MONEY_PAD_CLASS,
                            netSurplusAmountClass(trailingNet),
                          )}
                        >
                          <FormattedAmount text={signed(trailingNet)} />
                        </span>
                      </TableCell>
                    ) : null}
                  </TableRow>
                </TableBody>
              </Table>
            </div>
          </TooltipProvider>
        </>
      )}
    </section>
  );
}
