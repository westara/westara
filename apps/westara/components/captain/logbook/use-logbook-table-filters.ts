"use client";

import { useCallback, useMemo } from "react";
import type { LogbookAccount } from "@/components/captain/logbook/logbook-table-types";
import type { LogbookBulkScope } from "@/components/captain/logbook-bulk-identifier-sheet";
import { useLogbookFiltersExpanded } from "@/components/captain/logbook-filter-collapsible";
import { LOGBOOK_SUMMARY_STRIP_STORAGE_KEY } from "@/components/captain/logbook-summary-strip";
import { useCaptainStripExpanded } from "@/components/captain/use-captain-strip-expanded";
import type { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";

type LogbookCopy = ReturnType<typeof useLogbookCopy>;

export function useLogbookTableFilters({
  debouncedQuery,
  accountFilters,
  typeFilters,
  yearFilters,
  hasPanelFiltersOnLoad,
  totalCount,
  filterAccounts,
  logbookCopy,
}: {
  debouncedQuery: string;
  accountFilters: string[];
  typeFilters: string[];
  yearFilters: number[];
  hasPanelFiltersOnLoad: boolean;
  totalCount: number;
  filterAccounts: LogbookAccount[];
  logbookCopy: LogbookCopy;
}) {
  const listFilters = useMemo(
    () => ({
      query: debouncedQuery,
      accountIds: accountFilters.length > 0 ? accountFilters : undefined,
      transactionTypes: typeFilters.length > 0 ? typeFilters : undefined,
      years: yearFilters.length > 0 ? yearFilters : undefined,
    }),
    [debouncedQuery, accountFilters, typeFilters, yearFilters],
  );

  const hasActiveFilters =
    accountFilters.length > 0 ||
    typeFilters.length > 0 ||
    yearFilters.length > 0 ||
    debouncedQuery.trim().length > 0;

  const hasPanelFilters =
    accountFilters.length > 0 ||
    typeFilters.length > 0 ||
    yearFilters.length > 0;

  const panelActiveCount = useMemo(() => {
    let count = 0;
    if (debouncedQuery.trim().length > 0) count += 1;
    if (accountFilters.length > 0) count += 1;
    if (yearFilters.length > 0) count += 1;
    if (typeFilters.length > 0) count += 1;
    return count;
  }, [accountFilters, debouncedQuery, yearFilters, typeFilters]);

  const { expanded: filtersExpanded, toggleExpanded: toggleFiltersExpanded } =
    useLogbookFiltersExpanded(hasPanelFilters || hasPanelFiltersOnLoad);

  const { expanded: summaryExpanded, toggleExpanded: toggleSummaryExpanded } =
    useCaptainStripExpanded(LOGBOOK_SUMMARY_STRIP_STORAGE_KEY);

  const logbookFilterSummary = useMemo(
    () => ({
      totalCount,
      accountLabel:
        accountFilters.length > 0
          ? logbookCopy.formatAccountSelectionLabel(
              accountFilters
                .map(
                  (id) =>
                    filterAccounts.find((account) => account.id === id)?.name,
                )
                .filter((name): name is string => Boolean(name)),
            )
          : undefined,
      yearLabel:
        yearFilters.length > 0
          ? logbookCopy.formatYearRangeLabel(yearFilters)
          : undefined,
      typeLabel:
        typeFilters.length > 0
          ? logbookCopy.formatAccountSelectionLabel(
              typeFilters.map((type) => logbookCopy.typeFilterLabel(type)),
              logbookCopy.allTypesLabel,
              2,
            )
          : undefined,
      query: debouncedQuery.trim() || undefined,
    }),
    [
      totalCount,
      filterAccounts,
      accountFilters,
      yearFilters,
      typeFilters,
      debouncedQuery,
      logbookCopy,
    ],
  );

  return {
    listFilters,
    hasActiveFilters,
    panelActiveCount,
    filtersExpanded,
    toggleFiltersExpanded,
    summaryExpanded,
    toggleSummaryExpanded,
    logbookFilterSummary,
  };
}

export function useLogbookTableFilterSetters({
  onAccountFiltersChange,
  onYearFiltersChange,
  onTypeFiltersChange,
  filterAccounts,
  accountTransactionCounts,
}: {
  onAccountFiltersChange?: (accountIds: string[]) => void;
  onYearFiltersChange?: (years: number[]) => void;
  onTypeFiltersChange?: (types: string[]) => void;
  filterAccounts: LogbookAccount[];
  accountTransactionCounts: Record<string, number>;
}) {
  const setAccountFilterValue = useCallback(
    (accountId: string) => {
      onAccountFiltersChange?.([accountId]);
    },
    [onAccountFiltersChange],
  );

  const setAccountFiltersValue = useCallback(
    (next: string[]) => {
      onAccountFiltersChange?.(next);
    },
    [onAccountFiltersChange],
  );

  const setYearFiltersValue = useCallback(
    (next: number[]) => {
      onYearFiltersChange?.(next);
    },
    [onYearFiltersChange],
  );

  const setTypeFiltersValue = useCallback(
    (next: string[]) => {
      onTypeFiltersChange?.(next);
    },
    [onTypeFiltersChange],
  );

  const accountChipOptions = useMemo(
    () =>
      filterAccounts.map((account) => ({
        ...account,
        count: accountTransactionCounts[account.id] ?? 0,
      })),
    [filterAccounts, accountTransactionCounts],
  );

  return {
    setAccountFilterValue,
    setAccountFiltersValue,
    setYearFiltersValue,
    setTypeFiltersValue,
    accountChipOptions,
  };
}

export function useLogbookTableBulkSummary({
  bulkScope,
  pageRows,
  selectedIds,
  pageRowById,
  selectedRowById,
  filterAccounts,
  accountFilters,
  yearFilters,
  debouncedQuery,
  typeFilters,
  logbookCopy,
}: {
  bulkScope: LogbookBulkScope;
  pageRows: LogbookRow[];
  selectedIds: Set<string>;
  pageRowById: Map<string, LogbookRow>;
  selectedRowById: Record<string, LogbookRow>;
  filterAccounts: LogbookAccount[];
  accountFilters: string[];
  yearFilters: number[];
  debouncedQuery: string;
  typeFilters: string[];
  logbookCopy: LogbookCopy;
}) {
  const bulkSampleRows = useMemo(() => {
    if (bulkScope === "filtered") return pageRows;
    const rows: LogbookRow[] = [];
    for (const id of selectedIds) {
      const row = pageRowById.get(id) ?? selectedRowById[id];
      if (row) rows.push(row);
    }
    return rows;
  }, [bulkScope, pageRowById, pageRows, selectedIds, selectedRowById]);

  const bulkFilterSummary = useMemo(
    () => ({
      accountName:
        accountFilters.length > 0
          ? logbookCopy.formatAccountSelectionLabel(
              accountFilters
                .map(
                  (id) =>
                    filterAccounts.find((account) => account.id === id)?.name,
                )
                .filter((name): name is string => Boolean(name)),
            )
          : undefined,
      year:
        yearFilters.length > 0
          ? logbookCopy.formatYearRangeLabel(yearFilters)
          : undefined,
      query: debouncedQuery,
      typeLabel:
        typeFilters.length > 0
          ? logbookCopy.formatAccountSelectionLabel(
              typeFilters.map((type) => logbookCopy.typeFilterLabel(type)),
              logbookCopy.allTypesLabel,
              2,
            )
          : undefined,
    }),
    [
      filterAccounts,
      accountFilters,
      yearFilters,
      debouncedQuery,
      typeFilters,
      logbookCopy,
    ],
  );

  return { bulkSampleRows, bulkFilterSummary };
}
