"use client";

import { useMemo, useState } from "react";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import {
  MobileListCard,
  MobileStat,
} from "@/components/captain/mobile-list-card";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type BudgetEntryRow,
  type BudgetYearSummary,
  filterBudgetByYearMonth,
  monthLabel,
} from "@/lib/captain/budget/budget-shared";
import {
  BUDGET_FILTER_CHIP_ACTIVE_CLASS,
  BUDGET_FILTER_CHIP_CLASS,
  BUDGET_FILTER_CHIP_IDLE_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import { budgetRowsToCsv, downloadCsv } from "@/lib/captain/core/csv-export";

import { CaptainExportIcon } from "@/lib/captain/core/transfer-icons-shared";
import {
  REPORTS_KPI_CARD_CLASS,
  REPORTS_MOBILE_LIST_CLASS,
  REPORTS_ROW_BASE_CLASS,
  REPORTS_TABLE_SHELL_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { cn } from "@/lib/utils";

type BudgetGridProps = {
  rows: BudgetEntryRow[];
  years: BudgetYearSummary[];
  defaultYear: number;
  defaultMonth: number;
};

function varianceClass(value: number) {
  if (value === 0) return "text-muted-foreground";
  return value > 0
    ? "text-[var(--captain-crimson)]"
    : "text-[var(--captain-gold)]";
}

export function BudgetGrid({
  rows,
  years,
  defaultYear,
  defaultMonth,
}: BudgetGridProps) {
  const { money, signed } = useFormatBaseMoney();
  const budgetCopy = useBudgetCopy();
  const scene = useIntroSceneCopy();
  const gridCopy = budgetCopy.forecastGrid;
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);

  const monthsForYear = useMemo(
    () =>
      [
        ...new Set(rows.filter((r) => r.year === year).map((r) => r.month)),
      ].sort((a, b) => a - b),
    [rows, year],
  );

  const monthEntries = useMemo(
    () => filterBudgetByYearMonth(rows, year, month),
    [rows, year, month],
  );

  const monthTotals = useMemo(() => {
    let planned = 0;
    let actual = 0;
    for (const row of monthEntries) {
      planned += row.planned;
      actual += row.actual;
    }
    return { planned, actual, variance: actual - planned };
  }, [monthEntries]);

  const yearSummary = years.find((y) => y.year === year);
  const monthName = monthLabel(month);

  if (rows.length === 0) {
    return (
      <CaptainEmptyState
        picture={<Illustration name="no-budget" />}
        title={scene.titles.s2}
        description={scene.bodies.s2}
      />
    );
  }

  return (
    <div className="reports-toolbar-table-stack">
      <div className="reports-page-toolbar flex flex-wrap items-center gap-3">
        <select
          value={year}
          onChange={(e) => {
            const nextYear = Number(e.target.value);
            setYear(nextYear);
            const nextMonths = [
              ...new Set(
                rows.filter((r) => r.year === nextYear).map((r) => r.month),
              ),
            ].sort((a, b) => a - b);
            if (!nextMonths.includes(month)) {
              setMonth(nextMonths[nextMonths.length - 1] ?? 1);
            }
          }}
          className="h-9 rounded-md border border-border/80 bg-card/40 px-2.5 text-sm"
          aria-label={gridCopy.toolbar.yearAria}
        >
          {years.map((y) => (
            <option key={y.year} value={y.year}>
              {y.year}
            </option>
          ))}
        </select>
        <div className="captain-scroll-hint flex flex-nowrap gap-1 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
          {monthsForYear.map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setMonth(m)}
              className={cn(
                BUDGET_FILTER_CHIP_CLASS,
                month === m
                  ? BUDGET_FILTER_CHIP_ACTIVE_CLASS
                  : BUDGET_FILTER_CHIP_IDLE_CLASS,
              )}
              aria-pressed={month === m}
            >
              {monthLabel(m)}
            </button>
          ))}
        </div>
        <Button
          variant="outline"
          size="sm"
          className="ml-auto gap-1.5"
          onClick={() =>
            downloadCsv(
              `budget-${year}.csv`,
              budgetRowsToCsv(
                rows
                  .filter((r) => r.year === year)
                  .map((row) => ({
                    year: row.year,
                    month: row.month,
                    category: row.category,
                    planned: row.planned,
                    actual: row.actual,
                    variance: row.variance,
                  })),
              ),
            )
          }
          aria-label={gridCopy.toolbar.exportCsvAria}
        >
          <CaptainExportIcon className="size-4" aria-hidden />
          {gridCopy.toolbar.exportCsv}
        </Button>
      </div>

      <div className="captain-kpi-scroll sm:grid sm:grid-cols-3 sm:gap-3">
        <div className={cn("fleet-kpi rounded-xl", REPORTS_KPI_CARD_CLASS)}>
          <p className="captain-type-label text-muted-foreground">
            {gridCopy.kpi.planned(monthName)}
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            <FormattedAmount text={money(monthTotals.planned)} />
          </p>
        </div>
        <div className={cn("fleet-kpi rounded-xl", REPORTS_KPI_CARD_CLASS)}>
          <p className="captain-type-label text-muted-foreground">
            {gridCopy.kpi.actual(monthName)}
          </p>
          <p className="mt-1 font-mono text-xl font-semibold tabular-nums">
            <FormattedAmount text={money(monthTotals.actual)} />
          </p>
        </div>
        <div
          className={cn(
            "fleet-kpi fleet-kpi-accent rounded-xl",
            REPORTS_KPI_CARD_CLASS,
          )}
        >
          <p className="captain-type-label text-muted-foreground">
            {gridCopy.kpi.variance}
          </p>
          <p
            className={cn(
              "mt-1 font-mono text-xl font-semibold tabular-nums",
              varianceClass(monthTotals.variance),
            )}
          >
            <FormattedAmount text={signed(monthTotals.variance)} />
          </p>
          {yearSummary ? (
            <p className="mt-2 captain-type-meta captain-kpi-subline text-muted-foreground">
              <FormattedNumericText
                text={gridCopy.kpi.ytd(
                  year,
                  money(yearSummary.actual),
                  money(yearSummary.planned),
                )}
              />
            </p>
          ) : null}
        </div>
      </div>

      <ul
        className={REPORTS_MOBILE_LIST_CLASS}
        aria-label={gridCopy.categoriesAria}
      >
        {monthEntries.length === 0 ? (
          <li className="rounded-xl border border-dashed border-border/70 px-4 py-8 text-center text-sm text-muted-foreground">
            {gridCopy.noEntries(monthName, year)}
          </li>
        ) : (
          monthEntries.map((row) => (
            <li key={row.id}>
              <MobileListCard>
                <p className="font-medium">{row.category}</p>
                <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border/50 pt-3">
                  <MobileStat
                    label={gridCopy.table.planned}
                    value={money(row.planned)}
                  />
                  <MobileStat
                    label={gridCopy.table.actual}
                    value={money(row.actual)}
                    align="right"
                  />
                  <MobileStat
                    label={gridCopy.table.delta}
                    value={signed(row.variance)}
                    valueClassName={varianceClass(row.variance)}
                    align="right"
                  />
                </div>
              </MobileListCard>
            </li>
          ))
        )}
      </ul>

      <div className={REPORTS_TABLE_SHELL_CLASS}>
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{gridCopy.table.category}</TableHead>
              <TableHead className="text-right">
                {gridCopy.table.planned}
              </TableHead>
              <TableHead className="text-right">
                {gridCopy.table.actual}
              </TableHead>
              <TableHead className="text-right">
                {gridCopy.table.delta}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {monthEntries.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={4}
                  className="py-8 text-center text-sm text-muted-foreground"
                >
                  {gridCopy.noEntries(monthName, year)}
                </TableCell>
              </TableRow>
            ) : (
              monthEntries.map((row) => (
                <TableRow key={row.id} className={REPORTS_ROW_BASE_CLASS}>
                  <TableCell className="font-medium">{row.category}</TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums text-muted-foreground">
                    <FormattedAmount text={money(row.planned)} />
                  </TableCell>
                  <TableCell className="text-right font-mono text-sm tabular-nums">
                    <FormattedAmount text={money(row.actual)} />
                  </TableCell>
                  <TableCell
                    className={cn(
                      "text-right font-mono text-sm font-medium tabular-nums",
                      varianceClass(row.variance),
                    )}
                  >
                    <FormattedAmount text={signed(row.variance)} />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
