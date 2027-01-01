"use client";

import { useId, useState } from "react";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetForecastAmountCell } from "@/components/captain/budget/budget-forecast-amount-cell";
import { BudgetForecastLineMenu } from "@/components/captain/budget/budget-forecast-line-menu";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";

import type { ForecastActiveCell } from "@/lib/captain/budget/budget-forecast-cell-shared";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import {
  forecastVisiblePeriodScope,
  isSteadyAcrossMonths,
  sumLinePlannedForMonths,
} from "@/lib/captain/budget/budget-forecast-view-shared";
import {
  monthLabel as formatForecastMonth,
  type YearForecastLine,
  type YearForecastTable,
} from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FOCUS_COLUMN_CLASS,
  BUDGET_FORECAST_MOBILE_GROUP_CLASS,
  BUDGET_FORECAST_MOBILE_LINE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";

import { cn } from "@/lib/utils";

type BudgetYearForecastMobileProps = {
  forecast: YearForecastTable;
  view: BudgetForecastView;
  visibleMonths: number[];
  highlightMonth?: number;
  showNowBand: boolean;
  activeCell?: ForecastActiveCell | null;
  onSelectCell?: (
    flow: BudgetFlow,
    line: YearForecastLine,
    month: number,
  ) => void;
  onRemoveLine?: (
    flow: BudgetFlow,
    line: YearForecastLine,
    deleted: number,
  ) => void;
  onReclassifyLine?: (line: YearForecastLine) => void;
  personNames?: Record<string, string>;
  showPersonLabels?: boolean;
  showPeriodTotal?: boolean;
};

type MobileSection = {
  title: string;
  flow: BudgetFlow;
  lines: YearForecastLine[];
};

/** 32px glyph, 44px hit — keeps identity on one baseline with the total. */
const MOBILE_LINE_MENU_TRIGGER_CLASS =
  "relative size-8 after:absolute after:-inset-1.5 after:content-['']";

function monthStripCols(count: number): string {
  if (count >= 3) return "grid-cols-3";
  if (count === 2) return "grid-cols-2";
  return "grid-cols-1";
}

function periodTotalClass(flow: BudgetFlow, amount: number): string {
  if (amount === 0) return "text-muted-foreground";
  if (flow === "income") return "text-[var(--captain-gold)]";
  return "text-foreground";
}

function sumSectionPlanned(
  sections: MobileSection[],
  months: number[],
): number {
  return sections.reduce(
    (sum, section) =>
      sum +
      section.lines.reduce(
        (lineSum, line) => lineSum + sumLinePlannedForMonths(line, months),
        0,
      ),
    0,
  );
}

function SteadyPerMonthMeta({
  template,
  amount,
}: {
  template: string;
  amount: string;
}) {
  const token = "{amount}";
  const index = template.indexOf(token);
  const amountNode = (
    <span className="whitespace-nowrap font-mono tabular-nums">
      <FormattedAmount text={amount} />
    </span>
  );
  if (index === -1) {
    return (
      <span className="captain-type-meta mt-0.5 block text-muted-foreground">
        {amountNode} {template}
      </span>
    );
  }
  return (
    <span className="captain-type-meta mt-0.5 block text-muted-foreground">
      {template.slice(0, index)}
      {amountNode}
      {template.slice(index + token.length)}
    </span>
  );
}

function MobileMonthCells({
  line,
  year,
  flow,
  visibleMonths,
  highlightMonth,
  showNowBand,
  activeCell,
  onSelectCell,
  formatLocale,
  money,
}: {
  line: YearForecastLine;
  year: number;
  flow: BudgetFlow;
  visibleMonths: number[];
  highlightMonth?: number;
  showNowBand: boolean;
  activeCell?: ForecastActiveCell | null;
  onSelectCell?: BudgetYearForecastMobileProps["onSelectCell"];
  formatLocale: string;
  money: (amount: number) => string;
}) {
  return (
    <div
      className={cn(
        "mt-2.5 grid min-w-0 gap-x-1",
        monthStripCols(visibleMonths.length),
      )}
    >
      {visibleMonths.map((month) => {
        const amount = line.byMonth[month] ?? 0;
        const isNow =
          showNowBand && highlightMonth != null && month === highlightMonth;
        const isEmpty = amount <= 0;
        return (
          <div
            key={`${line.key}-${month}`}
            className={cn("min-w-0", isNow && BUDGET_FOCUS_COLUMN_CLASS)}
          >
            <p
              className={cn(
                "captain-type-meta mb-0.5 px-1.5 text-right leading-none",
                isNow
                  ? "font-medium text-[var(--captain-gold)]"
                  : "text-muted-foreground",
              )}
            >
              {formatForecastMonth(month, formatLocale)}
            </p>
            <BudgetForecastAmountCell
              year={year}
              month={month}
              line={line}
              amount={amount}
              meta={line.byMonthMeta[month]}
              formatted={isEmpty ? "—" : money(amount)}
              className="min-h-11"
              valueClassName={
                isEmpty || (showNowBand && highlightMonth != null && !isNow)
                  ? "font-normal text-muted-foreground/70"
                  : "font-medium text-foreground"
              }
              isActive={
                activeCell?.lineKey === line.key && activeCell.month === month
              }
              isCurrentMonth={isNow}
              onSelect={() => onSelectCell?.(flow, line, month)}
            />
          </div>
        );
      })}
    </div>
  );
}

function MobileLineCard({
  line,
  flow,
  year,
  visibleMonths,
  highlightMonth,
  showNowBand,
  activeCell,
  onSelectCell,
  onRemoveLine,
  onReclassifyLine,
  trailingLabel,
  personLabel,
  showPeriodTotal,
}: {
  line: YearForecastLine;
  flow: BudgetFlow;
  year: number;
  visibleMonths: number[];
  highlightMonth?: number;
  showNowBand: boolean;
  activeCell?: ForecastActiveCell | null;
  onSelectCell?: BudgetYearForecastMobileProps["onSelectCell"];
  onRemoveLine?: BudgetYearForecastMobileProps["onRemoveLine"];
  onReclassifyLine?: BudgetYearForecastMobileProps["onReclassifyLine"];
  trailingLabel: string;
  personLabel?: string | null;
  showPeriodTotal: boolean;
}) {
  const budgetCopy = useBudgetCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  const monthsId = useId();
  const steady = isSteadyAcrossMonths(line, visibleMonths);
  const [expanded, setExpanded] = useState(false);
  const trailing = sumLinePlannedForMonths(line, visibleMonths);
  const categoryLabel = budgetCopy.categoryLabel(line.category);
  const person = personLabel?.trim() || null;
  const trailingFormatted = money(trailing);
  const perMonth = line.byMonth[visibleMonths[0] ?? 0] ?? 0;
  const showMonths = !steady || expanded;

  const totalNode = showPeriodTotal ? (
    <span className="shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums tracking-tight text-muted-foreground">
      <span className="sr-only">{trailingLabel} </span>
      <FormattedAmount text={trailingFormatted} />
    </span>
  ) : null;

  const identity = (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-base font-medium leading-snug">
        {categoryLabel}
      </span>
      {person ? (
        <span className="captain-type-meta mt-0.5 block truncate leading-snug text-muted-foreground">
          {person}
        </span>
      ) : null}
    </span>
  );

  const textColumn = (
    <span className="min-w-0 flex-1">
      <span className="flex min-w-0 items-baseline gap-3">
        {identity}
        {totalNode}
      </span>
      {steady ? (
        <SteadyPerMonthMeta
          template={budgetCopy.forecastGrid.steadyPerMonth}
          amount={money(perMonth)}
        />
      ) : null}
    </span>
  );

  return (
    <li>
      <div className={BUDGET_FORECAST_MOBILE_LINE_CLASS}>
        <div className="flex min-w-0 items-start gap-2">
          {steady ? (
            <button
              type="button"
              className="captain-focus-ring flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-md text-left"
              aria-expanded={expanded}
              aria-controls={monthsId}
              onClick={() => setExpanded((open) => !open)}
            >
              <BudgetCategoryTile category={line.category} flow={flow} />
              {textColumn}
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <BudgetCategoryTile category={line.category} flow={flow} />
              {textColumn}
            </div>
          )}
          {onRemoveLine || onReclassifyLine ? (
            <BudgetForecastLineMenu
              year={year}
              line={line}
              onRemoved={(deleted) => onRemoveLine?.(flow, line, deleted)}
              onReclassify={onReclassifyLine}
              triggerClassName={MOBILE_LINE_MENU_TRIGGER_CLASS}
            />
          ) : null}
        </div>
        {showMonths ? (
          <div id={monthsId}>
            <MobileMonthCells
              line={line}
              year={year}
              flow={flow}
              visibleMonths={visibleMonths}
              highlightMonth={highlightMonth}
              showNowBand={showNowBand}
              activeCell={activeCell}
              onSelectCell={onSelectCell}
              formatLocale={formatLocale}
              money={money}
            />
          </div>
        ) : null}
      </div>
    </li>
  );
}

export function BudgetYearForecastMobile({
  forecast,
  view,
  visibleMonths,
  highlightMonth,
  showNowBand,
  activeCell,
  onSelectCell,
  onRemoveLine,
  onReclassifyLine,
  personNames,
  showPersonLabels,
  showPeriodTotal = true,
}: BudgetYearForecastMobileProps) {
  const budgetCopy = useBudgetCopy();
  const { money, formatLocale } = useFormatBaseMoney();
  const gridCopy = budgetCopy.forecastGrid;
  const trailingLabel = budgetCopy.forecastTrailingColumnAria(
    view,
    visibleMonths.length,
  );
  const periodScope = forecastVisiblePeriodScope({
    view,
    year: forecast.year,
    months: visibleMonths,
    monthLabel: (month) => formatForecastMonth(month, formatLocale),
  });
  const expenseMonthPlanned =
    showNowBand &&
    highlightMonth != null &&
    visibleMonths.includes(highlightMonth)
      ? (forecast.expense.monthTotals[highlightMonth] ?? 0)
      : null;

  const incomeSections = (
    [
      {
        title: gridCopy.sections.fixedIncome,
        flow: "income" as const,
        lines: forecast.income.fixed,
      },
      {
        title: gridCopy.sections.variableIncome,
        flow: "income" as const,
        lines: forecast.income.variable,
      },
      {
        title: gridCopy.sections.oneOffIncome,
        flow: "income" as const,
        lines: forecast.income.oneTime,
      },
    ] satisfies MobileSection[]
  ).filter((section) => section.lines.length > 0);

  const expenseSections = (
    [
      {
        title: gridCopy.sections.fixedBills,
        flow: "expense" as const,
        lines: forecast.expense.fixed,
      },
      {
        title: gridCopy.sections.flexibleSpending,
        flow: "expense" as const,
        lines: forecast.expense.variable,
      },
      {
        title: gridCopy.sections.oneOff,
        flow: "expense" as const,
        lines: forecast.expense.oneTime,
      },
    ] satisfies MobileSection[]
  ).filter((section) => section.lines.length > 0);

  const renderFlowGroup = (
    bandLabel: string,
    sections: MobileSection[],
    flow: BudgetFlow,
    leadIn: boolean,
  ) => {
    if (sections.length === 0) return null;
    const chapterTotal = sumSectionPlanned(sections, visibleMonths);
    return (
      <li className={cn(leadIn && "mt-6")}>
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p
            className={cn(
              "captain-type-label tracking-[0.14em]",
              flow === "income"
                ? "text-[var(--captain-gold)]"
                : "text-foreground",
            )}
          >
            {bandLabel}
          </p>
          {flow === "expense" && expenseMonthPlanned != null ? (
            <p className="captain-type-meta whitespace-nowrap text-muted-foreground">
              {formatForecastMonth(highlightMonth ?? 1, formatLocale)}{" "}
              <span className="font-mono tabular-nums">
                <FormattedAmount text={money(expenseMonthPlanned)} />
              </span>
            </p>
          ) : null}
          {showPeriodTotal ? (
            <p
              className={cn(
                "ml-auto flex shrink-0 items-baseline gap-2 whitespace-nowrap font-mono text-base font-medium tabular-nums tracking-tight",
                periodTotalClass(flow, chapterTotal),
              )}
            >
              <span className="captain-type-meta font-sans font-normal text-muted-foreground">
                {periodScope}
              </span>
              <span className="sr-only">{trailingLabel} </span>
              <FormattedAmount text={money(chapterTotal)} />
            </p>
          ) : null}
        </div>
        <div className="space-y-4">
          {sections.map((section) => (
            <div key={section.title}>
              <p className="captain-type-meta mb-2 px-0.5 font-medium text-muted-foreground">
                {section.title}
              </p>
              <ul className={BUDGET_FORECAST_MOBILE_GROUP_CLASS}>
                {section.lines.map((line) => (
                  <MobileLineCard
                    key={line.key}
                    line={line}
                    flow={section.flow}
                    year={forecast.year}
                    visibleMonths={visibleMonths}
                    highlightMonth={highlightMonth}
                    showNowBand={showNowBand}
                    activeCell={activeCell}
                    onSelectCell={onSelectCell}
                    onRemoveLine={onRemoveLine}
                    onReclassifyLine={onReclassifyLine}
                    trailingLabel={trailingLabel}
                    personLabel={
                      showPersonLabels && line.userId
                        ? personNames?.[line.userId]
                        : undefined
                    }
                    showPeriodTotal={showPeriodTotal}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>
      </li>
    );
  };

  return (
    <TooltipProvider delay={200}>
      <div className="captain-mobile-only mb-4">
        <ul className="fleet-stagger mt-3">
          {renderFlowGroup(
            gridCopy.sections.income,
            incomeSections,
            "income",
            false,
          )}
          {renderFlowGroup(
            gridCopy.sections.expenses,
            expenseSections,
            "expense",
            incomeSections.length > 0,
          )}
        </ul>
      </div>
    </TooltipProvider>
  );
}
