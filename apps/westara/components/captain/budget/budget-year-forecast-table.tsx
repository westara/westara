"use client";

import { Maximize2, Sigma, X } from "lucide-react";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";

import { useBudgetDraftBasisLabel } from "@/components/captain/budget/budget-draft-basis-note";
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
import { SegmentedControl } from "@/components/ui/segmented-control";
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
  /** Booked months among the last twelve. */
  draftBasisMonths?: number;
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
  draftBasisMonths = 0,
  showBuildPlanHint = false,
  onOpenBuildPlan,
  onRemoveLine,
  onReclassifyLine,
  personNames,
  showPersonLabels,
}: BudgetYearForecastTableProps) {
  const basisLabel = useBudgetDraftBasisLabel();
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

  type FullscreenRange = "all" | "q1" | "q2" | "q3" | "q4";
  const [fullscreen, setFullscreen] = useState(false);
  const [fsRange, setFsRange] = useState<FullscreenRange>("all");

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !activeCell) setFullscreen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [fullscreen, activeCell]);

  const fullscreenMonths =
    fsRange === "q1"
      ? [1, 2, 3]
      : fsRange === "q2"
        ? [4, 5, 6]
        : fsRange === "q3"
          ? [7, 8, 9]
          : fsRange === "q4"
            ? [10, 11, 12]
            : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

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

  const subtotalsPill = (
    <button
      type="button"
      onClick={handleToggleSubtotals}
      className={cn(
        "captain-focus-ring captain-touch inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-medium transition-colors",
        showSubtotals
          ? "border-[var(--captain-gold)]/45 bg-[var(--captain-gold)]/12 text-foreground"
          : "border-border/70 bg-transparent text-muted-foreground hover:border-border hover:text-foreground",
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
        className={cn(
          "size-3.5",
          showSubtotals ? "text-[var(--captain-gold)]" : "opacity-65",
        )}
        aria-hidden
      />
      <span>{gridCopy.subtotalsToggle.label}</span>
    </button>
  );

  const renderDesktopTable = (
    months: number[],
    tableView: BudgetForecastView,
    fullCanvas: boolean,
  ) => {
    const focusMode = tableView === "focus";
    const tLabel = budgetCopy.forecastTrailingColumnLabel(
      tableView,
      months.length,
    );
    const tAria = budgetCopy.forecastTrailingColumnAria(
      tableView,
      months.length,
    );
    const tNet =
      tableView === "year" && months.length === 12
        ? forecast.netAnnual
        : sumMonthTotalsForMonths(forecast.netMonthTotals, months);
    const colSpan = months.length + 1 + (showSubtotals ? 1 : 0);

    return (
      <TooltipProvider delay={200}>
        <div
          className={cn(
            BUDGET_TABLE_SHELL_CLASS,
            !fullCanvas && "captain-desktop-only captain-scroll-hint",
            !fullCanvas && focusMode && "max-w-3xl",
            fullCanvas && "min-h-0 flex-1 overflow-auto",
          )}
        >
          <Table>
            <TableHeader
              className={cn(fullCanvas && "sticky top-0 z-[3] bg-background")}
            >
              <TableRow className="hover:bg-transparent border-b border-border/20">
                <TableHead
                  className={cn(
                    "captain-type-label sticky left-0 z-[4] bg-background py-1 font-medium text-muted-foreground shadow-[8px_0_0_var(--background)]",
                    focusMode
                      ? "min-w-[12rem]"
                      : "min-w-[10.5rem] max-w-[12rem]",
                  )}
                >
                  {gridCopy.category}
                </TableHead>
                {months.map((month) => (
                  <TableHead
                    key={month}
                    data-forecast-month={month}
                    className={cn(
                      forecastMonthHeadClassName(
                        month,
                        highlightMonth,
                        showNowBand,
                        focusMode,
                      ),
                      fullCanvas && "bg-background",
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
                    aria-label={tAria}
                    title={tAria}
                  >
                    <span className="inline-flex items-center justify-end gap-1">
                      <Sigma
                        className="size-3 shrink-0 text-[var(--captain-gold)]"
                        aria-hidden
                      />
                      <span>{tLabel}</span>
                    </span>
                  </TableHead>
                ) : null}
              </TableRow>
            </TableHeader>
            <TableBody>
              {hasIncomeLines ? (
                <ForecastFlowBand
                  label={gridCopy.sections.income}
                  colSpan={colSpan}
                  flow="income"
                />
              ) : null}
              {renderIncomeBlock(
                forecast.income,
                forecast.year,
                tableView,
                months,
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
                  colSpan={colSpan}
                  flow="expense"
                  leadIn={hasIncomeLines}
                />
              ) : null}
              {renderExpenseBlock(
                forecast.expense,
                forecast.year,
                tableView,
                months,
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
                <TableCell
                  className={cn(
                    "sticky left-0 bg-background py-1.5 font-medium text-foreground shadow-[8px_0_0_var(--background)]",
                    fullCanvas
                      ? "bottom-0 z-[4] border-t-2 border-border/40"
                      : "z-[1]",
                  )}
                >
                  <BudgetSectionHelp
                    title={gridCopy.netSurplus}
                    help={gridCopy.netSurplusHelp}
                  />
                </TableCell>
                {months.map((month) => {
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
                      className={cn(
                        monthBodyClassName(
                          month,
                          highlightMonth,
                          showNowBand,
                          focusMode,
                        ),
                        fullCanvas &&
                          "sticky bottom-0 z-[3] border-t-2 border-border/40 bg-background",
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
                    className={cn(
                      BUDGET_FORECAST_TRAILING_CELL_CLASS,
                      fullCanvas &&
                        "sticky bottom-0 z-[3] border-t-2 border-border/40",
                    )}
                  >
                    <span
                      className={cn(
                        BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
                        BUDGET_FORECAST_MONEY_PAD_CLASS,
                        netSurplusAmountClass(tNet),
                      )}
                    >
                      <FormattedAmount text={signed(tNet)} />
                    </span>
                  </TableCell>
                ) : null}
              </TableRow>
            </TableBody>
          </Table>
        </div>
      </TooltipProvider>
    );
  };

  return (
    <section id="budget-year-forecast" className={BUDGET_PANEL_CLASS}>
      <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3">
        <p className="bridge-section-label min-w-0 text-pretty">{panelTitle}</p>
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
          {hasLines && onToggleView ? (
            <BudgetForecastViewFlip view={view} onToggle={onToggleView} />
          ) : null}
          {hasLines ? subtotalsPill : null}
          {hasLines ? (
            <button
              type="button"
              onClick={() => {
                setFsRange("all");
                setFullscreen(true);
              }}
              className="captain-focus-ring hidden h-8 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-transparent px-3 text-xs font-medium text-muted-foreground transition-colors hover:border-border hover:bg-muted/30 hover:text-foreground md:inline-flex"
              aria-label={gridCopy.fullscreen.open}
              title={gridCopy.fullscreen.open}
            >
              <Maximize2 className="size-3.5" aria-hidden />
              <span>{gridCopy.fullscreen.open}</span>
            </button>
          ) : null}
        </div>
      </div>

      {!hasLines ? (
        <div className="space-y-3 py-8 text-center">
          <p className="text-sm text-muted-foreground">
            {showBuildPlanHint
              ? gridCopy.emptyBuildPlan(forecast.year)
              : gridCopy.emptyNoLines(forecast.year)}
          </p>
          {showBuildPlanHint ? (
            <p className="captain-type-meta text-muted-foreground">
              {basisLabel(draftBasisMonths)}
            </p>
          ) : null}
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
            onReclassifyLine={onReclassifyLine}
            personNames={personNames}
            showPersonLabels={showPersonLabels}
            showPeriodTotal={showSubtotals}
          />

          {renderDesktopTable(visibleMonths, view, false)}

          {fullscreen && typeof document !== "undefined"
            ? createPortal(
                <div
                  role="dialog"
                  aria-modal="true"
                  aria-label={gridCopy.yearForecast(forecast.year)}
                  className="fixed inset-0 z-40 hidden bg-black/55 p-3 backdrop-blur-xs md:flex"
                  onClick={(event) => {
                    if (event.target === event.currentTarget) {
                      setFullscreen(false);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape" && !activeCell) {
                      setFullscreen(false);
                    }
                  }}
                >
                  <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-border/70 bg-background shadow-2xl">
                    <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border/40 bg-card/80 px-5 py-3.5">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="font-[family-name:var(--font-captain-display)] text-lg font-semibold tracking-tight text-foreground">
                          {gridCopy.yearForecast(forecast.year)}
                        </h2>
                        <SegmentedControl<FullscreenRange>
                          size="compact"
                          aria-label={gridCopy.viewFlip.ariaGroup}
                          className="w-auto shrink-0 captain-segmented--calm"
                          value={fsRange}
                          options={[
                            {
                              value: "all",
                              label: gridCopy.fullscreen.allMonths,
                            },
                            { value: "q1", label: "Q1" },
                            { value: "q2", label: "Q2" },
                            { value: "q3", label: "Q3" },
                            { value: "q4", label: "Q4" },
                          ]}
                          onChange={setFsRange}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        {subtotalsPill}
                        <button
                          type="button"
                          onClick={() => setFullscreen(false)}
                          className="captain-focus-ring inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-transparent px-3 text-xs font-medium text-foreground transition-colors hover:border-border hover:bg-muted/40"
                        >
                          <X className="size-3.5" aria-hidden />
                          <span>{gridCopy.fullscreen.close}</span>
                        </button>
                      </div>
                    </div>
                    <div className="flex min-h-0 flex-1 flex-col p-5">
                      {renderDesktopTable(
                        fullscreenMonths,
                        fsRange === "all" ? "year" : "focus",
                        true,
                      )}
                    </div>
                  </div>
                </div>,
                document.body,
              )
            : null}
        </>
      )}
    </section>
  );
}
