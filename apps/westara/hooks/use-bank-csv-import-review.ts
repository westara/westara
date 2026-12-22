"use client";

/**
 * Review table: save filters, rule apply / undo, and paged rows.
 */

import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { ChartConfig } from "@/components/ui/chart";
import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import {
  applyOneBudgetRuleToImportRows,
  undoBankCsvRuleApplySnapshot,
} from "@/lib/captain/ai/bank-csv-autopilot-shared";
import { mergeCategoryOptionLabels } from "@/lib/captain/ai/bank-csv-import-session-shared";
import {
  type BankCsvTableFilter,
  bankCsvSaveFiltersReducer,
  clampBankCsvTablePage,
  filterBankCsvReviewRows,
  sortBankCsvReviewRowsLatestFirst,
} from "@/lib/captain/ai/bank-csv-import-ui-shared";
import {
  applyAllSuggestions,
  applyRowSuggestion,
  BANK_CSV_REVIEW_PAGE_SIZE,
  type BankCsvSaveMergeMode,
  type BankCsvTransactionRow,
  buildBankCsvSavePlan,
} from "@/lib/captain/ai/bank-csv-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetCustomCategory,
  customCategoryLabelsForFlow,
} from "@/lib/captain/budget/budget-custom-categories-shared";
import {
  type BudgetPlatformCategoryOverride,
  budgetCategoryOptionsWithPlatformOverrides,
} from "@/lib/captain/budget/budget-platform-overrides-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  CHART_CAPTAIN_GOLD,
  CHART_CASH,
} from "@/lib/captain/core/chart-colors-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

export function useBankCsvImportReview(input: {
  state: BankCsvImportState;
  copy: BankCsvCopy;
  categoryLabel: (category: string) => string;
  platformOverrides: readonly BudgetPlatformCategoryOverride[];
  customCategories: readonly BudgetCustomCategory[];
}) {
  const { copy, categoryLabel, platformOverrides, customCategories } = input;
  const {
    saveFilters,
    setSaveFilters,
    rows,
    setRows,
    rowsRef,
    result,
    markCategoriesProtected,
    setRuleAppliedRowIds,
    lastRuleApplySnapshot,
    setLastRuleApplySnapshot,
    setRememberedPayees,
  } = input.state;

  const mergeMode = saveFilters.mergeMode;
  const includeExpenses = saveFilters.includeExpenses;
  const includeIncome = saveFilters.includeIncome;
  const excludeAccountTransfers = saveFilters.excludeAccountTransfers;
  const saveOptionsOpen = saveFilters.saveOptionsOpen;
  const insightsOpen = saveFilters.insightsOpen;
  const tableFilter = saveFilters.tableFilter;
  const tablePage = saveFilters.tablePage;
  const setMergeMode = (
    mode:
      | BankCsvSaveMergeMode
      | ((prev: BankCsvSaveMergeMode) => BankCsvSaveMergeMode),
  ) => {
    setSaveFilters((s) => {
      const next = typeof mode === "function" ? mode(s.mergeMode) : mode;
      return bankCsvSaveFiltersReducer(s, {
        type: "set_merge_mode",
        mode: next,
      });
    });
  };
  const setIncludeExpenses = (
    value: boolean | ((prev: boolean) => boolean),
  ) => {
    setSaveFilters((s) => {
      const next =
        typeof value === "function" ? value(s.includeExpenses) : value;
      if (next === s.includeExpenses) return s;
      return bankCsvSaveFiltersReducer(s, { type: "toggle_include_expenses" });
    });
  };
  const setIncludeIncome = (value: boolean | ((prev: boolean) => boolean)) => {
    setSaveFilters((s) => {
      const next = typeof value === "function" ? value(s.includeIncome) : value;
      if (next === s.includeIncome) return s;
      return bankCsvSaveFiltersReducer(s, { type: "toggle_include_income" });
    });
  };
  const setExcludeAccountTransfers = (
    value: boolean | ((prev: boolean) => boolean),
  ) => {
    setSaveFilters((s) => {
      const next =
        typeof value === "function" ? value(s.excludeAccountTransfers) : value;
      return bankCsvSaveFiltersReducer(s, {
        type: "set_exclude_account_transfers",
        value: next,
      });
    });
  };
  const setSaveOptionsOpen = (
    value: boolean | ((prev: boolean) => boolean),
  ) => {
    setSaveFilters((s) => {
      const next =
        typeof value === "function" ? value(s.saveOptionsOpen) : value;
      return bankCsvSaveFiltersReducer(s, {
        type: "set_save_options_open",
        open: next,
      });
    });
  };
  const setInsightsOpen = (value: boolean | ((prev: boolean) => boolean)) => {
    setSaveFilters((s) => {
      const next = typeof value === "function" ? value(s.insightsOpen) : value;
      return bankCsvSaveFiltersReducer(s, {
        type: "set_insights_open",
        open: next,
      });
    });
  };
  const setTableFilter = (
    value:
      | BankCsvTableFilter
      | ((prev: BankCsvTableFilter) => BankCsvTableFilter),
  ) => {
    setSaveFilters((s) => {
      const next = typeof value === "function" ? value(s.tableFilter) : value;
      return bankCsvSaveFiltersReducer(s, {
        type: "set_table_filter",
        filter: next,
      });
    });
  };
  const setTablePage = useCallback(
    (value: number | ((prev: number) => number)) => {
      setSaveFilters((s) => {
        const next = typeof value === "function" ? value(s.tablePage) : value;
        return bankCsvSaveFiltersReducer(s, {
          type: "set_table_page",
          page: next,
        });
      });
    },
    [setSaveFilters],
  );

  const chartConfig = useMemo(
    () =>
      ({
        value: { label: copy.chartSpent, ...CHART_CAPTAIN_GOLD },
        secondary: { label: copy.chartCumulative, ...CHART_CASH },
      }) satisfies ChartConfig,
    [copy.chartSpent, copy.chartCumulative],
  );

  const tableFilterOptions = useMemo(
    () =>
      copy.filters.options.map((opt) => ({
        ...opt,
        icon:
          opt.value === "expense"
            ? ArrowUpRight
            : opt.value === "income"
              ? ArrowDownLeft
              : undefined,
      })),
    [copy.filters.options],
  );

  function updateRowCategory(id: string, category: string) {
    markCategoriesProtected([id]);
    // User manually overrode → clear any "applied by rule" indicator
    setRuleAppliedRowIds((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, category } : r)));
  }

  function applySuggestionForRow(id: string) {
    markCategoriesProtected([id]);
    setRows((prev) =>
      prev.map((r) => (r.id === id ? applyRowSuggestion(r) : r)),
    );
  }

  function applySuggestions() {
    setRows((prev) => {
      markCategoriesProtected(prev.map((r) => r.id));
      return applyAllSuggestions(prev);
    });
    toast.success(copy.toasts.suggestionsApplied);
  }

  // Apply a just-created rule (from "Merken") to all matching rows in the current import.
  function applyRuleToImportRows(rule: BudgetRuleRow) {
    const applied = applyOneBudgetRuleToImportRows(rowsRef.current, rule);
    setRows(applied.rows);
    if (applied.changedIds.length > 0) {
      markCategoriesProtected(applied.changedIds);
      setRuleAppliedRowIds((prevSet) => {
        const nextSet = new Set(prevSet);
        applied.changedIds.forEach((id) => {
          nextSet.add(id);
        });
        return nextSet;
      });
      if (applied.snapshot.size > 0) {
        setLastRuleApplySnapshot(applied.snapshot);
      }
      if (applied.rememberedToken) {
        setRememberedPayees((prevSet) => {
          const nextSet = new Set(prevSet);
          nextSet.add(applied.rememberedToken as string);
          return nextSet;
        });
      }
      toast.success(
        copy.toasts.autopilotApplied?.(applied.changedIds.length) ??
          `Autopilot applied to ${applied.changedIds.length} lines`,
      );
    } else {
      toast.message(copy.toasts.autopilotNoMatches);
    }
  }

  function undoLastRuleApplies() {
    if (!lastRuleApplySnapshot) return;

    setRows((prev) =>
      undoBankCsvRuleApplySnapshot(prev, lastRuleApplySnapshot),
    );

    setRuleAppliedRowIds((prevSet) => {
      const nextSet = new Set(prevSet);
      lastRuleApplySnapshot.forEach((_, id) => {
        nextSet.delete(id);
      });
      return nextSet;
    });

    setLastRuleApplySnapshot(null);
    toast.message(copy.autopilot.undoApplied);
  }

  function categoriesForRow(flow: BankCsvTransactionRow["flow"]): string[] {
    const canonical = budgetCategoryOptionsWithPlatformOverrides(
      flow,
      platformOverrides,
    ).map((o) => o.value);
    const custom = customCategoryLabelsForFlow(customCategories, flow);
    return mergeCategoryOptionLabels(canonical, custom);
  }
  const expenseRowCount = rows.filter((r) => r.flow === "expense").length;
  const incomeRowCount = rows.filter((r) => r.flow === "income").length;
  const transferRowCount = rows.filter((r) =>
    isBudgetAccountTransferCategory(r.category),
  ).length;
  const savePlan = useMemo(
    () =>
      buildBankCsvSavePlan(rows, {
        includeExpenses,
        includeIncome,
        excludeAccountTransfers,
      }),
    [rows, includeExpenses, includeIncome, excludeAccountTransfers],
  );
  const savePlanSummary = copy.formatSavePlanSummary(savePlan);
  const suggestionCount = rows.filter(
    (r) => r.suggestedCategory && r.suggestionDelta != null && !r.applied,
  ).length;
  const visibleRows = useMemo(
    () =>
      sortBankCsvReviewRowsLatestFirst(
        filterBankCsvReviewRows(rows, tableFilter),
      ),
    [rows, tableFilter],
  );

  // Reset pager when filter or import set changes (render-time adjust).
  // set_table_filter already zeros page; this covers row-count shrink only.
  const tableFilterKey = `${tableFilter}::${rows.length}`;
  const [prevTableFilterKey, setPrevTableFilterKey] = useState(tableFilterKey);
  if (prevTableFilterKey !== tableFilterKey) {
    setPrevTableFilterKey(tableFilterKey);
    setSaveFilters((s) =>
      bankCsvSaveFiltersReducer(s, { type: "reset_table_chrome" }),
    );
  }

  const tablePageCount = Math.max(
    1,
    Math.ceil(visibleRows.length / BANK_CSV_REVIEW_PAGE_SIZE),
  );
  const safeTablePage = clampBankCsvTablePage(
    tablePage,
    visibleRows.length,
    BANK_CSV_REVIEW_PAGE_SIZE,
  );
  const pagedRows = useMemo(() => {
    const start = safeTablePage * BANK_CSV_REVIEW_PAGE_SIZE;
    return visibleRows.slice(start, start + BANK_CSV_REVIEW_PAGE_SIZE);
  }, [visibleRows, safeTablePage]);
  const pieData = useMemo(
    () =>
      result?.categoryChart.map((c, i) => ({
        ...c,
        label: categoryLabel(c.label),
        fill: `var(--color-cat-${i})`,
      })),
    [result?.categoryChart, categoryLabel],
  );
  const waterfallData = useMemo(
    () =>
      result?.waterfallChart.map((point) => ({
        ...point,
        label: categoryLabel(point.label),
      })) ?? [],
    [result?.waterfallChart, categoryLabel],
  );

  return {
    saveFilters,
    mergeMode,
    includeExpenses,
    includeIncome,
    excludeAccountTransfers,
    saveOptionsOpen,
    insightsOpen,
    tableFilter,
    tablePage,
    setMergeMode,
    setIncludeExpenses,
    setIncludeIncome,
    setExcludeAccountTransfers,
    setSaveOptionsOpen,
    setInsightsOpen,
    setTableFilter,
    setTablePage,
    tableFilterOptions,
    updateRowCategory,
    applySuggestionForRow,
    applySuggestions,
    applyRuleToImportRows,
    undoLastRuleApplies,
    categoriesForRow,
    expenseRowCount,
    incomeRowCount,
    transferRowCount,
    savePlan,
    savePlanSummary,
    suggestionCount,
    visibleRows,
    tablePageCount,
    safeTablePage,
    pagedRows,
    pieData,
    waterfallData,
    chartConfig,
  };
}

export type BankCsvImportReviewModel = ReturnType<
  typeof useBankCsvImportReview
>;
