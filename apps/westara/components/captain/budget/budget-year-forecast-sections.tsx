"use client";

import type { ReactNode } from "react";
import { BudgetSectionHelp } from "@/components/captain/budget/budget-field-help";
import { BudgetForecastAmountCell } from "@/components/captain/budget/budget-forecast-amount-cell";
import { BudgetForecastCategoryCell } from "@/components/captain/budget/budget-forecast-category-cell";
import { BudgetForecastLineMenu } from "@/components/captain/budget/budget-forecast-line-menu";
import {
  amountClass,
  monthBodyClassName,
} from "@/components/captain/budget/budget-year-forecast-classes";
import type { BudgetYearForecastTableProps } from "@/components/captain/budget/budget-year-forecast-table";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { TableCell, TableRow } from "@/components/ui/table";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  earliestMonthWithAmount,
  type ForecastActiveCell,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import { budgetForecastSparkValues } from "@/lib/captain/budget/budget-forecast-sparkline";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import { sumLinePlannedForMonths } from "@/lib/captain/budget/budget-forecast-view-shared";
import type {
  YearForecastLine,
  YearForecastSlice,
} from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FORECAST_MONEY_CELL_CLASS,
  BUDGET_FORECAST_MONEY_PAD_CLASS,
  BUDGET_FORECAST_SUBTOTAL_BAND_CLASS,
  BUDGET_FORECAST_SUBTOTAL_ROW_CLASS,
  BUDGET_FORECAST_SUBTOTAL_STICKY_CLASS,
  BUDGET_FORECAST_SUBTOTAL_TRAILING_CLASS,
  BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
  BUDGET_FORECAST_TRAILING_CELL_CLASS,
  BUDGET_ROW_BASE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

/**
 * Quiet chapter band for income vs expenses — more air than sub-section heads.
 * `leadIn` adds the income→expense chapter gap (spacer via padding only).
 */
export function ForecastFlowBand({
  label,
  colSpan,
  flow,
  leadIn = false,
}: {
  label: string;
  colSpan: number;
  flow: BudgetFlow;
  leadIn?: boolean;
}) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell
        colSpan={colSpan}
        className={cn(
          "border-0 bg-transparent",
          // Extra chapter air only before Ausgaben (income → expense break).
          leadIn ? "pt-7 pb-2 sm:pt-8 sm:pb-2.5" : "pt-2 pb-1.5",
        )}
      >
        <p
          className={cn(
            "captain-type-label tracking-[0.14em]",
            flow === "income"
              ? "text-[var(--captain-gold)]"
              : "text-foreground",
          )}
        >
          {label}
        </p>
      </TableCell>
    </TableRow>
  );
}

export function ForecastSection({
  title,
  subtotalLabel,
  flow,
  lines,
  year,
  view,
  visibleMonths,
  highlightMonth,
  showNowBand,
  activeCell,
  onSelectCell,
  onRemoveLine,
  onReclassifyLine,
  formatSubtotal,
  sumLabel,
  showSubtotals = true,
  personNames,
  showPersonLabels,
}: {
  title: ReactNode;
  subtotalLabel: string;
  flow: BudgetFlow;
  lines: YearForecastLine[];
  year: number;
  view: BudgetForecastView;
  visibleMonths: number[];
  highlightMonth?: number;
  showNowBand: boolean;
  activeCell?: ForecastActiveCell | null;
  onSelectCell?: BudgetYearForecastTableProps["onSelectCell"];
  onRemoveLine?: BudgetYearForecastTableProps["onRemoveLine"];
  onReclassifyLine?: BudgetYearForecastTableProps["onReclassifyLine"];
  formatSubtotal: (label: string) => string;
  /** Short visible name — same word as the year column (Summe / Total). */
  sumLabel: string;
  showSubtotals?: boolean;
  personNames?: Record<string, string>;
  showPersonLabels?: boolean;
}) {
  const { money } = useFormatBaseMoney();
  if (lines.length === 0) return null;

  const isFocusView = view === "focus";
  const sectionTrailing = lines.reduce(
    (sum, line) => sum + sumLinePlannedForMonths(line, visibleMonths),
    0,
  );
  const colSpan = visibleMonths.length + 1 + (showSubtotals ? 1 : 0);

  return (
    <>
      <TableRow className="hover:bg-transparent border-t border-border/10">
        <TableCell
          colSpan={colSpan}
          /* Subheads stay muted — only EINNAHMEN / AUSGABEN bands carry gold. */
          className="captain-type-label py-1.5 font-medium text-muted-foreground/75"
        >
          {title}
        </TableCell>
      </TableRow>
      {lines.map((line) => {
        const lineTrailing = sumLinePlannedForMonths(line, visibleMonths);
        return (
          <TableRow
            key={line.key}
            className={cn(
              BUDGET_ROW_BASE_CLASS,
              "group transition-colors hover:bg-[color-mix(in_srgb,var(--muted)_28%,var(--background))]",
            )}
          >
            <TableCell
              className={cn(
                "sticky left-0 z-[1] bg-background py-1.5 shadow-[8px_0_0_var(--background)] transition-colors group-hover:bg-[color-mix(in_srgb,var(--muted)_28%,var(--background))] group-hover:shadow-[8px_0_0_color-mix(in_srgb,var(--muted)_28%,var(--background))]",
                isFocusView ? "min-w-[12rem]" : "min-w-[10.5rem] max-w-[12rem]",
              )}
            >
              <div className="relative flex items-center">
                <div className="min-w-0 flex-1">
                  <BudgetForecastCategoryCell
                    line={line}
                    sparkValues={
                      isFocusView
                        ? budgetForecastSparkValues(line.byMonth)
                        : undefined
                    }
                    personLabel={
                      showPersonLabels && line.userId
                        ? personNames?.[line.userId]
                        : undefined
                    }
                    // Category label is an identifier (not a data value).
                    // Clicking a specific month cell (or annual total) opens the plan editor.
                    // This avoids opening an arbitrary "latest" month (often Dec) when clicking the line name.
                    onSelect={undefined}
                  />
                </div>
                {onRemoveLine || onReclassifyLine ? (
                  <div
                    className={cn(
                      "transition-opacity duration-captain-whisper motion-reduce:transition-none",
                      isFocusView
                        ? "ml-1 shrink-0"
                        : "pointer-events-none absolute right-0 top-1/2 z-[2] -translate-y-1/2 pl-3 opacity-0 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100 has-[[data-popup-open]]:pointer-events-auto has-[[data-popup-open]]:opacity-100 motion-reduce:pointer-events-auto motion-reduce:opacity-100",
                    )}
                  >
                    <BudgetForecastLineMenu
                      year={year}
                      line={line}
                      onRemoved={(deleted) =>
                        onRemoveLine?.(flow, line, deleted)
                      }
                      onReclassify={onReclassifyLine}
                      triggerClassName={
                        isFocusView
                          ? undefined
                          : "size-7 rounded-md bg-background/95 shadow-xs ring-1 ring-border/40 hover:bg-muted/80"
                      }
                    />
                  </div>
                ) : null}
              </div>
            </TableCell>
            {visibleMonths.map((month) => {
              const amount = line.byMonth[month] ?? 0;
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
                  <BudgetForecastAmountCell
                    year={year}
                    month={month}
                    line={line}
                    amount={amount}
                    meta={line.byMonthMeta[month]}
                    formatted={amount > 0 ? money(amount) : "—"}
                    valueClassName={amountClass(
                      amount,
                      month,
                      highlightMonth,
                      showNowBand,
                    )}
                    isActive={
                      activeCell?.lineKey === line.key &&
                      activeCell.month === month
                    }
                    isCurrentMonth={showNowBand && highlightMonth === month}
                    onSelect={() => onSelectCell?.(flow, line, month)}
                  />
                </TableCell>
              );
            })}
            {showSubtotals ? (
              <TableCell
                className={cn(
                  BUDGET_FORECAST_TRAILING_CELL_CLASS,
                  onSelectCell && "cursor-pointer hover:bg-muted/15",
                )}
                onClick={() => {
                  if (!onSelectCell) return;
                  // Prefer the current view month so the editor matches the grid.
                  const month =
                    highlightMonth ??
                    earliestMonthWithAmount(line) ??
                    visibleMonths[0] ??
                    1;
                  onSelectCell(flow, line, month);
                }}
              >
                <span
                  className={cn(
                    BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
                    BUDGET_FORECAST_MONEY_PAD_CLASS,
                  )}
                >
                  <FormattedAmount text={money(lineTrailing)} />
                </span>
              </TableCell>
            ) : null}
          </TableRow>
        );
      })}
      {showSubtotals && (
        <TableRow className={BUDGET_FORECAST_SUBTOTAL_ROW_CLASS}>
          <TableCell
            className={BUDGET_FORECAST_SUBTOTAL_STICKY_CLASS}
            aria-label={formatSubtotal(subtotalLabel)}
          >
            <span className="pl-0.5">{sumLabel}</span>
          </TableCell>
          {visibleMonths.map((month) => {
            const value = lines.reduce(
              (sum, line) => sum + (line.byMonth[month] ?? 0),
              0,
            );
            return (
              <TableCell
                key={month}
                className={cn(
                  BUDGET_FORECAST_MONEY_CELL_CLASS,
                  "min-w-[4.25rem]",
                  // Same band on every sum cell — skip “now” column gold so the
                  // rollup row stays one even strip (plan lines keep the band).
                  BUDGET_FORECAST_SUBTOTAL_BAND_CLASS,
                )}
              >
                <span
                  className={cn(
                    "block w-full text-right font-mono text-sm font-normal tabular-nums tracking-tight text-muted-foreground",
                    BUDGET_FORECAST_MONEY_PAD_CLASS,
                    value === 0 && "text-muted-foreground/45",
                  )}
                >
                  {value > 0 ? <FormattedAmount text={money(value)} /> : "—"}
                </span>
              </TableCell>
            );
          })}
          <TableCell className={BUDGET_FORECAST_SUBTOTAL_TRAILING_CLASS}>
            <span
              className={cn(
                BUDGET_FORECAST_TRAILING_AMOUNT_CLASS,
                BUDGET_FORECAST_MONEY_PAD_CLASS,
              )}
            >
              <FormattedAmount text={money(sectionTrailing)} />
            </span>
          </TableCell>
        </TableRow>
      )}
    </>
  );
}

export function renderIncomeBlock(
  slice: YearForecastSlice,
  year: number,
  view: BudgetForecastView,
  visibleMonths: number[],
  highlightMonth: number | undefined,
  showNowBand: boolean,
  sections: {
    fixedIncome: string;
    variableIncome: string;
    oneOffIncome: string;
  },
  forecastSectionHelp: (
    section:
      | "fixedIncome"
      | "variableIncome"
      | "oneOffIncome"
      | "fixed"
      | "variable"
      | "one_time",
  ) => string,
  formatSubtotal: (label: string) => string,
  sumLabel: string,
  activeCell?: ForecastActiveCell | null,
  onSelectCell?: BudgetYearForecastTableProps["onSelectCell"],
  onRemoveLine?: BudgetYearForecastTableProps["onRemoveLine"],
  onReclassifyLine?: BudgetYearForecastTableProps["onReclassifyLine"],
  showSubtotals = true,
  personNames?: Record<string, string>,
  showPersonLabels?: boolean,
) {
  return (
    <>
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.fixedIncome}
            help={forecastSectionHelp("fixedIncome")}
          />
        }
        subtotalLabel={sections.fixedIncome}
        flow="income"
        lines={slice.fixed}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        sumLabel={sumLabel}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.variableIncome}
            help={forecastSectionHelp("variableIncome")}
          />
        }
        subtotalLabel={sections.variableIncome}
        flow="income"
        lines={slice.variable}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        sumLabel={sumLabel}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.oneOffIncome}
            help={forecastSectionHelp("oneOffIncome")}
          />
        }
        subtotalLabel={sections.oneOffIncome}
        flow="income"
        lines={slice.oneTime}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        sumLabel={sumLabel}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
    </>
  );
}

export function renderExpenseBlock(
  slice: YearForecastSlice,
  year: number,
  view: BudgetForecastView,
  visibleMonths: number[],
  highlightMonth: number | undefined,
  showNowBand: boolean,
  sections: {
    fixedBills: string;
    flexibleSpending: string;
    spending: string;
    oneOff: string;
  },
  forecastSectionHelp: (
    section:
      | "fixedIncome"
      | "variableIncome"
      | "oneOffIncome"
      | "fixed"
      | "variable"
      | "one_time",
  ) => string,
  formatSubtotal: (label: string) => string,
  sumLabel: string,
  activeCell?: ForecastActiveCell | null,
  onSelectCell?: BudgetYearForecastTableProps["onSelectCell"],
  onRemoveLine?: BudgetYearForecastTableProps["onRemoveLine"],
  onReclassifyLine?: BudgetYearForecastTableProps["onReclassifyLine"],
  showSubtotals = true,
  personNames?: Record<string, string>,
  showPersonLabels?: boolean,
) {
  return (
    <>
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.fixedBills}
            help={forecastSectionHelp("fixed")}
          />
        }
        subtotalLabel={sections.fixedBills}
        sumLabel={sumLabel}
        flow="expense"
        lines={slice.fixed}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.flexibleSpending}
            help={forecastSectionHelp("variable")}
          />
        }
        subtotalLabel={sections.spending}
        sumLabel={sumLabel}
        flow="expense"
        lines={slice.variable}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
      <ForecastSection
        title={
          <BudgetSectionHelp
            title={sections.oneOff}
            help={forecastSectionHelp("one_time")}
          />
        }
        subtotalLabel={sections.oneOff}
        sumLabel={sumLabel}
        flow="expense"
        lines={slice.oneTime}
        year={year}
        view={view}
        visibleMonths={visibleMonths}
        highlightMonth={highlightMonth}
        showNowBand={showNowBand}
        activeCell={activeCell}
        onSelectCell={onSelectCell}
        onRemoveLine={onRemoveLine}
        onReclassifyLine={onReclassifyLine}
        formatSubtotal={formatSubtotal}
        showSubtotals={showSubtotals}
        personNames={personNames}
        showPersonLabels={showPersonLabels}
      />
    </>
  );
}
