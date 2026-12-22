"use client";

import { ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BudgetActualsTransferListRow,
  BudgetActualsTransferTableRow,
} from "@/components/captain/budget/budget-actuals-transfer-row";
import { BudgetCategoryFlowToolbar } from "@/components/captain/budget/budget-category-flow-toolbar";
import { BudgetCategoryRowBar } from "@/components/captain/budget/budget-category-row-bar";
import { BudgetCategorySummaryMobileList } from "@/components/captain/budget/budget-category-summary-mobile";
import {
  actualAmountClass,
  SECTION_TOTAL_CELL_CLASS,
  savingsLineOf,
  sectionTotalActualClass,
  varianceClass,
} from "@/components/captain/budget/budget-category-summary-paint";
import {
  type BudgetCategorySummaryTableProps,
  SortIndicator,
} from "@/components/captain/budget/budget-category-summary-table-parts";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { BudgetTableHeadHelp } from "@/components/captain/budget/budget-field-help";
import { BudgetSavingsActualAmount } from "@/components/captain/budget/budget-savings-actual-amount";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { resolveBudgetCategoryDisplayClassification } from "@/lib/captain/budget/budget-categories-shared";

import {
  aggregateCategorySummary,
  budgetActualsFlowChapterTitle,
  type CategorySummaryFlowFilter,
  type CategorySummaryRow,
  type CategorySummarySortColumn,
  categorySummaryPlanLinesHint,
  filterCategorySummaryRows,
  isActualsCategoryRowSelected,
  sectionTotals,
  shouldShowActualsTransferRow,
  sortCategorySummaryRows,
  splitCategorySummaryRowsByBooking,
} from "@/lib/captain/budget/budget-category-summary-shared";
import { categoryRowBar } from "@/lib/captain/budget/budget-spend-hero-shared";
import {
  BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
  BUDGET_CATEGORY_FILTER_MUTED_CLASS,
  BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
  BUDGET_CATEGORY_INDEX_LIST_CLASS,
  BUDGET_FOCUS_COLUMN_CLASS,
  BUDGET_FOCUS_COLUMN_HEADER_CLASS,
  BUDGET_PANEL_CLASS,
  BUDGET_PANEL_FLUSH_CLASS,
  BUDGET_ROW_BASE_CLASS,
  BUDGET_TABLE_SHELL_CLASS,
} from "@/lib/captain/budget/budget-ui-shared";
import type { SavingsLineView } from "@/lib/captain/budget/savings-shared";
import { formatEur, formatPctPoints } from "@/lib/captain/core/formatters";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

export function BudgetCategorySummaryTable({
  categories,
  monthLabel,
  selectedCategory = null,
  onSelectCategory,
  onClearCategory,
  headerActions,
  flowFilter: flowFilterProp,
  offPlanOnly: offPlanOnlyProp,
  onFlowFilterChange,
  onOffPlanOnlyChange,
  hideFlowChrome = false,
  yearAll = false,
  year = 0,
  periodShort = "",
  transferBookingCount = 0,
  onToggleTransfer,
  savingsParts = null,
  lens = "plan",
  bookingCounts = null,
}: BudgetCategorySummaryTableProps) {
  const copy = useBudgetCopy();
  const savingsLineCopy = useTranslations("budget.categorySummary");
  const { money, signed, flowActual, formatLocale } = useFormatBaseMoney();
  const savingsTip = useCallback(
    (view: SavingsLineView) => {
      if (!view.showTip) return null;
      return formatMessage(savingsLineCopy.raw("savingsLineTip"), {
        category: formatEur(view.categoryAmount, false, formatLocale),
        own: formatEur(view.ownAccountAmount, false, formatLocale),
      });
    },
    [formatLocale, savingsLineCopy],
  );
  const { categories: customCategories } = useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();
  const summary = copy.categorySummary;
  const sectionTitle = yearAll ? summary.titleYear : summary.title;

  const flowChapterTitle = useCallback(
    (flow: "income" | "expense") =>
      budgetActualsFlowChapterTitle({
        flowLabel: copy.flowLabel(flow),
        yearAll,
        monthShortLabel: periodShort,
        year,
        titleMonth: summary.chapterMonth,
        titleYear: summary.chapterYear,
      }),
    [
      copy,
      periodShort,
      summary.chapterMonth,
      summary.chapterYear,
      year,
      yearAll,
    ],
  );
  const table = copy.recentActivityTable;
  const controlledFlow = flowFilterProp !== undefined;

  /**
   * Actuals rollups pool txs by category — chip uses catalog defaults
   * (preferCategoryDefaults), not per-line stored kind. Multi-kind under one
   * category would still show the default kind only.
   */
  const classificationChipFor = useCallback(
    (row: CategorySummaryRow) => {
      const display = resolveBudgetCategoryDisplayClassification(
        row.category,
        row.flow,
        { entryKind: "variable", recurrence: null },
        {
          preferCategoryDefaults: true,
          custom: customCategories,
          platform: platformOverrides,
        },
      );
      return copy.categoryClassificationChip(
        display.entryKind,
        display.recurrence,
        row.flow,
      );
    },
    [copy, customCategories, platformOverrides],
  );

  const rowSubtitleFor = useCallback(
    (row: CategorySummaryRow) => {
      const parts = [classificationChipFor(row)];
      const count = bookingCounts?.[row.flow].get(row.category);
      if (count != null && count > 0)
        parts.push(copy.spendPage.heroBookings(count));
      if (lens === "share" && row.actual > 0) {
        parts.push(`${formatPctPoints(row.sharePct, formatLocale)}\u00a0%`);
      } else if (lens === "plan" && !(row.planned > 0) && row.actual !== 0) {
        parts.push(summary.noPlanMeta);
      }
      const planLines = categorySummaryPlanLinesHint(row);
      if (planLines == null) return { text: parts.join(" · ") };
      parts.push(summary.planLinesMeta(planLines));
      return { text: parts.join(" · "), title: summary.planLinesTitle };
    },
    [
      bookingCounts,
      classificationChipFor,
      copy.spendPage,
      formatLocale,
      lens,
      summary,
    ],
  );

  const barFor = useCallback(
    (row: CategorySummaryRow) => {
      const view = savingsLineOf(row, savingsParts);
      return categoryRowBar(lens, view.actual, row.planned, row.sharePct);
    },
    [lens, savingsParts],
  );

  const [flowFilterInternal, setFlowFilterInternal] =
    useState<CategorySummaryFlowFilter>("all");
  const [offPlanOnlyInternal, setOffPlanOnlyInternal] = useState(false);
  const flowFilter = controlledFlow ? flowFilterProp : flowFilterInternal;
  const offPlanOnly =
    offPlanOnlyProp !== undefined ? offPlanOnlyProp : offPlanOnlyInternal;
  const showTransferRow =
    Boolean(onToggleTransfer) &&
    shouldShowActualsTransferRow({
      flowFilter,
      offPlanOnly,
      count: transferBookingCount,
    });
  const setFlowFilter = onFlowFilterChange ?? setFlowFilterInternal;
  const applyFlowFilter = (next: CategorySummaryFlowFilter) => {
    if (next !== flowFilter && !controlledFlow) onClearCategory?.();
    setFlowFilter(next);
  };
  // Planned-but-unbooked rows fold under one line per flow until opened.
  const [unbookedOpen, setUnbookedOpen] = useState({
    income: false,
    expense: false,
  });
  // Spending leads; income folds to its total line until opened.
  const [incomeOpenState, setIncomeOpenState] = useState(false);
  const [sortColumn, setSortColumn] =
    useState<CategorySummarySortColumn>("actual");
  const [sortDesc, setSortDesc] = useState(true);

  const aggregated = useMemo(
    () => aggregateCategorySummary(categories),
    [categories],
  );

  const filtered = useMemo(
    () =>
      filterCategorySummaryRows(aggregated, {
        flowFilter,
        categoryLabel: copy.categoryLabel,
        offPlanOnly,
      }),
    [aggregated, flowFilter, offPlanOnly, copy.categoryLabel],
  );

  const sorted = useMemo(
    () =>
      sortCategorySummaryRows(
        filtered,
        sortColumn,
        sortDesc,
        copy.categoryLabel,
        formatLocale,
      ),
    [filtered, sortColumn, sortDesc, copy.categoryLabel, formatLocale],
  );

  const incomeRows = useMemo(
    () => sorted.filter((r) => r.flow === "income"),
    [sorted],
  );
  const expenseRows = useMemo(
    () => sorted.filter((r) => r.flow === "expense"),
    [sorted],
  );

  const incomeTotals = useMemo(() => sectionTotals(incomeRows), [incomeRows]);
  const expenseTotals = useMemo(
    () => sectionTotals(expenseRows),
    [expenseRows],
  );

  const selectedIsIncome = useMemo(
    () =>
      selectedCategory != null &&
      incomeRows.some((row) =>
        isActualsCategoryRowSelected(selectedCategory, flowFilter, row),
      ),
    [flowFilter, incomeRows, selectedCategory],
  );
  const incomeFoldable = flowFilter === "all" && expenseRows.length > 0;
  const incomeOpen = !incomeFoldable || incomeOpenState || selectedIsIncome;

  const isDefaultSort = sortColumn === "actual" && sortDesc;

  const resetSort = useCallback(() => {
    setSortColumn("actual");
    setSortDesc(true);
  }, []);

  function toggleSort(column: CategorySummarySortColumn) {
    if (sortColumn === column) {
      setSortDesc(!sortDesc);
    } else {
      setSortColumn(column);
      setSortDesc(column !== "category");
    }
  }

  function handleRowActivate(
    category: string,
    flow: CategorySummaryRow["flow"],
  ) {
    onSelectCategory?.(category, flow);
  }

  const handleClearCategory = useCallback(() => {
    onClearCategory?.();
  }, [onClearCategory]);

  // Esc clears active category filter when not typing in a field.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      const editing =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target?.isContentEditable;

      if (event.key === "Escape" && !editing && selectedCategory) {
        event.preventDefault();
        handleClearCategory();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleClearCategory, selectedCategory]);

  function sortColumnLabel(column: CategorySummarySortColumn): string {
    switch (column) {
      case "category":
        return summary.categoryColumn;
      case "planned":
        return table.planned;
      case "actual":
        return table.actual;
      case "variance":
        return table.variance;
      case "sharePct":
        return summary.shareColumn;
      default:
        return column;
    }
  }

  if (categories.length === 0) {
    return (
      <section
        className={
          hideFlowChrome ? BUDGET_PANEL_FLUSH_CLASS : BUDGET_PANEL_CLASS
        }
        aria-label={sectionTitle}
      >
        <p className="mt-2 text-center text-sm text-muted-foreground">
          {copy.categoryBreakdown.empty(monthLabel)}
        </p>
      </section>
    );
  }

  function renderSortableHead(
    column: CategorySummarySortColumn,
    label: string,
    align: "left" | "right" = "right",
    help?: string,
    /** Quiet row count beside Kategorie (replaces panel subtitle). */
    count?: number,
  ) {
    const isFocusColumn = column === "actual";
    return (
      <TableHead
        className={cn(
          // Column headers stay scannable — no 10px desktop shrink.
          "sticky top-0 z-[1] py-2 text-sm font-medium text-muted-foreground backdrop-blur-sm",
          isFocusColumn ? BUDGET_FOCUS_COLUMN_HEADER_CLASS : "bg-background/95",
          align === "right" && "text-right",
          column === "category" && "pr-3",
          column !== "category" && align === "right" && "pl-2",
        )}
        aria-sort={
          sortColumn === column
            ? sortDesc
              ? "descending"
              : "ascending"
            : "none"
        }
      >
        <div
          className={cn(
            "inline-flex items-center gap-0.5",
            align === "right" && "w-full justify-end",
          )}
        >
          <button
            type="button"
            className={cn(
              "group inline-flex items-center gap-1.5 text-sm font-medium transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
              isFocusColumn ? "text-foreground/85" : "text-muted-foreground",
            )}
            onClick={() => toggleSort(column)}
            aria-label={count != null ? `${label}, ${count}` : undefined}
          >
            {label}
            {count != null ? (
              <span
                className="font-mono text-sm font-normal tabular-nums text-muted-foreground/70"
                aria-hidden
              >
                {count}
              </span>
            ) : null}
            <SortIndicator
              column={column}
              activeColumn={sortColumn}
              isDesc={sortDesc}
            />
          </button>
          {help ? <BudgetTableHeadHelp label={label} help={help} /> : null}
        </div>
      </TableHead>
    );
  }

  function renderDesktopRows(
    rows: CategorySummaryRow[],
    flow: "income" | "expense",
    /** Extra chapter air before Ausgaben when both flows show. */
    leadIn = false,
  ) {
    if (rows.length === 0) return null;
    const totals = flow === "income" ? incomeTotals : expenseTotals;
    const sectionLabel = copy.flowLabel(flow);
    const { booked, unbooked } = splitCategorySummaryRowsByBooking(
      rows,
      (row) => savingsLineOf(row, savingsParts).actual,
      (row) => isActualsCategoryRowSelected(selectedCategory, flowFilter, row),
    );
    const showUnbooked = unbookedOpen[flow];

    const renderRow = (row: CategorySummaryRow) => {
      const view = savingsLineOf(row, savingsParts);
      const categoryName = copy.categoryLabel(row.category);
      const subtitle = rowSubtitleFor(row);
      const selected = isActualsCategoryRowSelected(
        selectedCategory,
        flowFilter,
        row,
      );
      const quiet = view.actual === 0;
      const bar = barFor(row);
      const barTitle =
        view.spentPct != null
          ? copy.categoryBreakdown.planUsed(String(Math.round(view.spentPct)))
          : undefined;

      return (
        <TableRow
          key={row.key}
          className={cn(
            BUDGET_ROW_BASE_CLASS,
            "cursor-pointer",
            selected && BUDGET_CATEGORY_FILTER_SELECTED_ROW_CLASS,
            Boolean(selectedCategory) &&
              !selected &&
              BUDGET_CATEGORY_FILTER_MUTED_CLASS,
          )}
          data-selected={selected || undefined}
          onClick={() => handleRowActivate(row.category, row.flow)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              handleRowActivate(row.category, row.flow);
            }
          }}
          tabIndex={0}
          aria-selected={selected}
          aria-label={
            selected
              ? copy.categoryBreakdown.clearCategoryAria(categoryName)
              : copy.categoryBreakdown.showCategoryAria(categoryName)
          }
        >
          <TableCell className="min-w-[16rem] py-2 pr-6">
            <div className="flex min-w-0 items-center gap-2">
              <BudgetCategoryTile category={row.category} />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span
                  className={cn(
                    "flex min-w-0 items-center gap-1.5 text-sm font-medium",
                    quiet
                      ? "font-normal text-muted-foreground"
                      : "text-foreground",
                  )}
                >
                  <span className="line-clamp-1">{categoryName}</span>
                  {selected ? (
                    <span
                      className="rounded-full bg-[var(--captain-gold)]/18 px-1.5 py-px captain-type-meta font-medium tracking-wide text-[var(--captain-gold)]"
                      title={copy.categoryBreakdown.filterActiveBadgeTitle}
                    >
                      {copy.categoryBreakdown.filterActiveBadge}
                    </span>
                  ) : null}
                </span>
                {bar ? (
                  <span className="block py-1" title={barTitle}>
                    <BudgetCategoryRowBar
                      bar={bar}
                      quiet={row.flow === "income" || quiet}
                    />
                  </span>
                ) : null}
                <span
                  className="line-clamp-1 captain-type-meta text-muted-foreground/65"
                  title={subtitle.title}
                >
                  {subtitle.text}
                </span>
              </div>
            </div>
          </TableCell>
          {/* Plan — secondary companion to Ist. */}
          <TableCell className="w-[7rem] whitespace-nowrap py-2 pl-2 text-right font-mono text-sm tabular-nums text-muted-foreground/80">
            <FormattedAmount text={money(row.planned)} />
          </TableCell>
          {/* Ist — focus column (money-critical primary). */}
          <TableCell
            className={cn(
              BUDGET_FOCUS_COLUMN_CLASS,
              "w-[7.5rem] whitespace-nowrap py-2 pl-2 text-right font-mono text-sm font-semibold tabular-nums tracking-tight",
              actualAmountClass(view.actual, row.flow),
            )}
          >
            <BudgetSavingsActualAmount
              text={flowActual(view.actual, row.flow)}
              tip={savingsTip(view)}
            />
          </TableCell>
          <TableCell
            className={cn(
              "w-[7rem] whitespace-nowrap py-2 pl-2 text-right font-mono text-sm tabular-nums",
              varianceClass(view.variance, row.flow, view.actual),
            )}
          >
            <FormattedAmount
              text={view.variance === 0 ? money(0) : signed(view.variance)}
            />
          </TableCell>
        </TableRow>
      );
    };

    const foldable = flow === "income" && incomeFoldable;
    const open = flow === "expense" || incomeOpen;
    const totalCells = (padY: string) => (
      <>
        <TableCell
          className={cn(
            SECTION_TOTAL_CELL_CLASS,
            padY,
            "w-[7rem] whitespace-nowrap pl-2 text-right font-mono text-sm tabular-nums text-muted-foreground",
          )}
        >
          <FormattedAmount text={money(totals.planned)} />
        </TableCell>
        <TableCell
          className={cn(
            SECTION_TOTAL_CELL_CLASS,
            padY,
            "w-[7.5rem] whitespace-nowrap pl-2 text-right font-mono text-sm font-semibold tabular-nums tracking-tight",
            sectionTotalActualClass(totals.actual, flow),
          )}
        >
          <FormattedAmount text={flowActual(totals.actual, flow)} />
        </TableCell>
        <TableCell
          className={cn(
            SECTION_TOTAL_CELL_CLASS,
            padY,
            "w-[7rem] whitespace-nowrap pl-2 text-right font-mono text-sm tabular-nums",
            varianceClass(totals.variance, flow, totals.actual),
          )}
        >
          <FormattedAmount
            text={totals.variance === 0 ? money(0) : signed(totals.variance)}
          />
        </TableCell>
      </>
    );
    const chapterTitle = (
      <span
        className={cn(
          BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
          flow === "income" ? "text-[var(--captain-gold)]" : "text-foreground",
        )}
      >
        {flowChapterTitle(flow)}
      </span>
    );

    return (
      <>
        {/* Chapter title — same grammar/size as Buchungen. Income folds. */}
        <TableRow className="hover:bg-transparent">
          <TableCell
            colSpan={foldable && !open ? 1 : 4}
            className={cn(
              "border-0 bg-transparent",
              leadIn ? "pt-7 pb-2 sm:pt-8 sm:pb-2.5" : "pt-3 pb-1.5",
            )}
          >
            {foldable ? (
              <button
                type="button"
                aria-expanded={open}
                // A selected income row keeps the section open.
                disabled={selectedIsIncome}
                onClick={() => setIncomeOpenState(!open)}
                className="captain-touch -ml-1 inline-flex min-h-11 items-center gap-1.5 rounded px-1 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40 md:min-h-8"
              >
                <ChevronRight
                  className={cn(
                    "size-4 text-muted-foreground transition-transform motion-reduce:transition-none",
                    open && "rotate-90",
                  )}
                  aria-hidden
                />
                {chapterTitle}
                {open ? null : (
                  <span className="sr-only">
                    {`${flowActual(totals.actual, flow)} ${copy.spendPage.heroPlanOfWord} ${money(totals.planned)}`}
                  </span>
                )}
              </button>
            ) : (
              <p>{chapterTitle}</p>
            )}
          </TableCell>
          {foldable && !open ? totalCells("border-0 pt-3 pb-1.5") : null}
        </TableRow>
        {open ? booked.map(renderRow) : null}
        {open && unbooked.length > 0 ? (
          <TableRow className="hover:bg-transparent border-0">
            <TableCell colSpan={4} className="py-1.5">
              <button
                type="button"
                aria-expanded={showUnbooked}
                onClick={() =>
                  setUnbookedOpen((prev) => ({ ...prev, [flow]: !prev[flow] }))
                }
                className="captain-touch inline-flex min-h-11 items-center gap-1.5 rounded px-1 captain-type-meta text-muted-foreground/80 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40 md:min-h-8"
              >
                <ChevronRight
                  className={cn(
                    "size-3.5 transition-transform motion-reduce:transition-none",
                    showUnbooked && "rotate-90",
                  )}
                  aria-hidden
                />
                {copy.categoryBreakdown.withoutActuals(unbooked.length)}
                <span className="text-muted-foreground/60">
                  {showUnbooked ? summary.unbookedHide : summary.unbookedShow}
                </span>
              </button>
            </TableCell>
          </TableRow>
        ) : null}
        {open && showUnbooked ? unbooked.map(renderRow) : null}
        {open ? (
          <TableRow className="hover:bg-transparent border-0">
            <TableCell
              className={cn(
                SECTION_TOTAL_CELL_CLASS,
                "py-2.5 pr-6 text-sm font-medium text-muted-foreground",
              )}
            >
              {summary.totalsLabel(sectionLabel)}
            </TableCell>
            {totalCells("py-2.5")}
          </TableRow>
        ) : null}
      </>
    );
  }

  function renderMobileList(
    rows: CategorySummaryRow[],
    flow: "income" | "expense",
  ) {
    const totals = flow === "income" ? incomeTotals : expenseTotals;
    const sectionLabel = copy.flowLabel(flow);
    return (
      <BudgetCategorySummaryMobileList
        rows={rows}
        flow={flow}
        totals={totals}
        totalsLabel={summary.totalsLabel(sectionLabel)}
        savingsParts={savingsParts}
        selectedCategory={selectedCategory}
        flowFilter={flowFilter}
        categoryLabel={copy.categoryLabel}
        clearCategoryAria={copy.categoryBreakdown.clearCategoryAria}
        showCategoryAria={copy.categoryBreakdown.showCategoryAria}
        rowSubtitleFor={rowSubtitleFor}
        progressColumn={summary.progressColumn}
        rowTotalAria={summary.rowTotalAria}
        savingsTip={savingsTip}
        flowActual={flowActual}
        money={money}
        signed={signed}
        onActivate={handleRowActivate}
        barFor={barFor}
      />
    );
  }

  /** Visible rows (respects flow / off-plan filters) — table Kategorie counter. */
  const categoryCount = sorted.length;

  const sortResetControl = !isDefaultSort ? (
    <button
      type="button"
      onClick={resetSort}
      className="captain-touch inline-flex min-h-11 items-center rounded px-1 captain-type-meta text-muted-foreground/70 transition-colors hover:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40 md:min-h-0"
      title={summary.sortResetTitle}
    >
      {summary.sortResetLabel(
        sortColumnLabel(sortColumn),
        sortDesc ? "↓" : "↑",
      )}
    </button>
  ) : null;

  return (
    <section
      className={hideFlowChrome ? BUDGET_PANEL_FLUSH_CLASS : BUDGET_PANEL_CLASS}
      aria-label={sectionTitle}
    >
      {hideFlowChrome ? (
        sortResetControl ? (
          <div className="mb-2 flex justify-end">{sortResetControl}</div>
        ) : null
      ) : (
        <BudgetCategoryFlowToolbar
          flowFilter={flowFilter}
          offPlanOnly={offPlanOnly}
          onFlowFilterChange={applyFlowFilter}
          onOffPlanOnlyChange={(value) => {
            if (onOffPlanOnlyChange) onOffPlanOnlyChange(value);
            else setOffPlanOnlyInternal(value);
          }}
          categoryCount={categoryCount}
          countTitle={summary.subtitle(monthLabel, categoryCount)}
          selectedCategory={selectedCategory}
          onClearCategory={handleClearCategory}
          trailing={
            <>
              {headerActions}
              {sortResetControl}
            </>
          }
          className="mb-4 px-0 pb-3 pt-0"
        />
      )}

      {/*
        Desktop table — w-max packs money columns below xl. From xl it spans
        the panel so its right edge lines up with Bookings; the colgroup gives
        the name column a fixed share so the spare width goes to the money
        columns, not into a gap mid-row.
      */}
      <div className={cn(BUDGET_TABLE_SHELL_CLASS, "captain-desktop-only")}>
        <TooltipProvider delay={200}>
          <Table className="w-full">
            <colgroup>
              <col />
              <col className="w-[8rem]" />
              <col className="w-[8.5rem]" />
              <col className="w-[8rem]" />
            </colgroup>
            <TableHeader>
              <TableRow className="hover:bg-transparent border-b border-border/20">
                {renderSortableHead(
                  "category",
                  summary.categoryColumn,
                  "left",
                  undefined,
                  categoryCount,
                )}
                {renderSortableHead(
                  "planned",
                  table.planned,
                  "right",
                  summary.plannedColumnHelp,
                )}
                {renderSortableHead(
                  "actual",
                  table.actual,
                  "right",
                  summary.actualColumnHelp,
                )}
                {renderSortableHead(
                  "variance",
                  table.variance,
                  "right",
                  summary.varianceColumnHelp,
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {(flowFilter === "all" || flowFilter === "expense") &&
                renderDesktopRows(expenseRows, "expense", false)}
              {(flowFilter === "all" || flowFilter === "income") &&
                renderDesktopRows(
                  incomeRows,
                  "income",
                  /* Spending → income chapter gap (same as Jahresprognose). */
                  flowFilter === "all" && expenseRows.length > 0,
                )}
              {showTransferRow && onToggleTransfer ? (
                <BudgetActualsTransferTableRow
                  count={transferBookingCount}
                  flowFilter={flowFilter}
                  offPlanOnly={offPlanOnly}
                  selectedCategory={selectedCategory}
                  separated={sorted.length > 0}
                  onToggle={onToggleTransfer}
                />
              ) : null}
              {sorted.length === 0 && !showTransferRow ? (
                <TableRow>
                  <TableCell
                    colSpan={4}
                    className="py-10 text-center text-sm text-muted-foreground"
                  >
                    {summary.noMatches}
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </TooltipProvider>
      </div>

      {/* Mobile list — one tap to filter; chapter air between flows. */}
      <div className="captain-mobile-only">
        <TooltipProvider delay={200}>
          {(flowFilter === "all" || flowFilter === "expense") &&
          expenseRows.length > 0 ? (
            <div>
              <p
                className={cn(
                  BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
                  "mb-2 text-foreground",
                )}
              >
                {flowChapterTitle("expense")}
              </p>
              {renderMobileList(expenseRows, "expense")}
            </div>
          ) : null}
          {(flowFilter === "all" || flowFilter === "income") &&
          incomeRows.length > 0 ? (
            <div
              className={cn(
                incomeFoldable && "mt-3 border-t border-border/20 pt-4",
              )}
            >
              {incomeFoldable ? (
                <button
                  type="button"
                  aria-expanded={incomeOpen}
                  disabled={selectedIsIncome}
                  onClick={() => setIncomeOpenState(!incomeOpen)}
                  className={cn(
                    "captain-touch flex min-h-11 w-full items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40",
                    incomeOpen && "mb-2",
                  )}
                >
                  <ChevronRight
                    className={cn(
                      "size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none",
                      incomeOpen && "rotate-90",
                    )}
                    aria-hidden
                  />
                  <span
                    className={cn(
                      BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
                      "min-w-0 flex-1 truncate text-[var(--captain-gold)]",
                    )}
                  >
                    {flowChapterTitle("income")}
                  </span>
                  {incomeOpen ? null : (
                    <span className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground">
                      <span
                        className={cn(
                          "font-semibold",
                          sectionTotalActualClass(
                            incomeTotals.actual,
                            "income",
                          ),
                        )}
                      >
                        <FormattedAmount
                          text={flowActual(incomeTotals.actual, "income")}
                        />
                      </span>
                      {` ${copy.spendPage.heroPlanOfWord} `}
                      <FormattedAmount text={money(incomeTotals.planned)} />
                    </span>
                  )}
                </button>
              ) : (
                <p
                  className={cn(
                    BUDGET_ACTUALS_CARD_HEADLINE_CLASS,
                    "mb-2 text-[var(--captain-gold)]",
                  )}
                >
                  {flowChapterTitle("income")}
                </p>
              )}
              {incomeOpen ? renderMobileList(incomeRows, "income") : null}
            </div>
          ) : null}
          {showTransferRow && onToggleTransfer ? (
            <div
              className={cn(
                sorted.length > 0 &&
                  "mt-3 border-t border-border/20 pt-6 sm:pt-7",
              )}
            >
              <ul className={BUDGET_CATEGORY_INDEX_LIST_CLASS}>
                <BudgetActualsTransferListRow
                  count={transferBookingCount}
                  flowFilter={flowFilter}
                  offPlanOnly={offPlanOnly}
                  selectedCategory={selectedCategory}
                  onToggle={onToggleTransfer}
                />
              </ul>
            </div>
          ) : null}
          {sorted.length === 0 && !showTransferRow ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {summary.noMatches}
            </p>
          ) : null}
        </TooltipProvider>
      </div>
    </section>
  );
}
