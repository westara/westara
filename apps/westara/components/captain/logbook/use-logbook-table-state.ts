"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LogbookTableProps } from "@/components/captain/logbook/logbook-table-types";
import { useLogbookTableExport } from "@/components/captain/logbook/use-logbook-table-export";
import {
  useLogbookTableBulkSummary,
  useLogbookTableFilterSetters,
  useLogbookTableFilters,
} from "@/components/captain/logbook/use-logbook-table-filters";
import type { LogbookBulkScope } from "@/components/captain/logbook-bulk-identifier-sheet";
import { toggleTableSort } from "@/components/captain/table-sort-head";
import { useCaptainStripExpanded } from "@/components/captain/use-captain-strip-expanded";
import type { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import type { useFormatLocale } from "@/hooks/use-format-locale";
import type { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  areLogbookRowsContiguousBySymbol,
  buildLogbookGroupedSegments,
  LOGBOOK_GROUP_BY_TICKER_STORAGE_KEY,
} from "@/lib/captain/reports/logbook-group-shared";
import { fetchLogbookListClient } from "@/lib/captain/reports/logbook-list-client-shared";
import type { LogbookRestorePlan } from "@/lib/captain/reports/logbook-restore-shared";
import type {
  LogbookRow,
  LogbookSortColumn,
  LogbookSortDir,
} from "@/lib/captain/reports/logbook-shared";
import {
  applyLogbookListPatch,
  buildLogbookSymbolTotalsMap,
  DEFAULT_LOGBOOK_PAGE_SIZE,
  DEFAULT_LOGBOOK_SORT_BY,
  DEFAULT_LOGBOOK_SORT_DIR,
  EMPTY_LOGBOOK_FILTER_TOTALS,
  LOGBOOK_SORT_DEFAULT_DESC,
  normalizeLogbookSearchQuery,
} from "@/lib/captain/reports/logbook-shared";
import { scrollLogbookTransactionIntoView } from "@/lib/captain/reports/logbook-table-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

const EMPTY_SYMBOL_CARRY = new Map<string, number>();

type LogbookTableDefaultedProp =
  | "accountFilters"
  | "yearFilters"
  | "typeFilters"
  | "initialQuery"
  | "optimisticPatch"
  | "optimisticVersion"
  | "highlightTransactionId"
  | "hasPanelFiltersOnLoad";

type LogbookTableStateArgs = Required<
  Pick<LogbookTableProps, LogbookTableDefaultedProp>
> &
  Pick<
    LogbookTableProps,
    | "initialList"
    | "filterAccounts"
    | "accountTransactionCounts"
    | "onAccountFiltersChange"
    | "onYearFiltersChange"
    | "onTypeFiltersChange"
    | "onQueryChange"
    | "onClearScopeFilters"
    | "listVersion"
    | "onMutation"
    | "baseCurrency"
  > & {
    logbookCopy: ReturnType<typeof useLogbookCopy>;
    toastCaptainError: ReturnType<
      typeof useCaptainErrorToast
    >["toastCaptainError"];
    localizeError: ReturnType<typeof useCaptainErrorToast>["localizeError"];
    formatLocale: ReturnType<typeof useFormatLocale>;
  };

export function useLogbookTableState({
  initialList,
  filterAccounts,
  accountTransactionCounts,
  accountFilters,
  onAccountFiltersChange,
  yearFilters,
  onYearFiltersChange,
  typeFilters,
  onTypeFiltersChange,
  initialQuery,
  onQueryChange,
  onClearScopeFilters,
  listVersion,
  optimisticPatch,
  optimisticVersion,
  onMutation,
  highlightTransactionId,
  hasPanelFiltersOnLoad,
  baseCurrency,
  logbookCopy,
  toastCaptainError,
  localizeError,
  formatLocale,
}: LogbookTableStateArgs) {
  const [list, setList] = useState(initialList);
  const [query, setQuery] = useState(initialQuery);
  const [querySyncEpoch, setQuerySyncEpoch] = useState(0);
  const adoptSearchDraft = useCallback((value: string) => {
    setQuery(value);
  }, []);
  const search = useCaptainSearchQuery(query, {
    remoteDelayMs: 300,
    syncEpoch: querySyncEpoch,
    onDraft: adoptSearchDraft,
  });
  const debouncedQuery = search.remoteQuery;
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(
    initialList.pageSize || DEFAULT_LOGBOOK_PAGE_SIZE,
  );
  const { expanded: groupByTicker, setExpanded: setGroupByTicker } =
    useCaptainStripExpanded(LOGBOOK_GROUP_BY_TICKER_STORAGE_KEY, false);
  const [sortBy, setSortBy] = useState<LogbookSortColumn>(
    DEFAULT_LOGBOOK_SORT_BY,
  );
  const [sortDir, setSortDir] = useState<LogbookSortDir>(
    DEFAULT_LOGBOOK_SORT_DIR,
  );
  const savedSortRef = useRef<{
    sortBy: LogbookSortColumn;
    sortDir: LogbookSortDir;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const skipNextFetch = useRef(true);
  const effectiveSortBy: LogbookSortColumn = groupByTicker ? "symbol" : sortBy;
  const effectiveSortDir: LogbookSortDir = groupByTicker ? "asc" : sortDir;

  const [symbolCarryByPage, setSymbolCarryByPage] = useState(
    () => new Map<number, Map<string, number>>(),
  );
  const sortDesc = sortDir === "desc";
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [selectedRowById, setSelectedRowById] = useState<
    Record<string, LogbookRow>
  >({});
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkScope, setBulkScope] = useState<LogbookBulkScope>("selected");
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteDialogOpen, setBulkDeleteDialogOpen] = useState(false);
  const { exporting, exportLogbook } = useLogbookTableExport({
    logbookCopy,
    debouncedQuery,
    accountFilters,
    yearFilters,
    typeFilters,
    formatLocale,
    baseCurrency,
    localizeError,
  });
  const [restoring, setRestoring] = useState(false);
  const restoreInputRef = useRef<HTMLInputElement>(null);
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const [restorePlan, setRestorePlan] = useState<LogbookRestorePlan | null>(
    null,
  );
  const [restorePayload, setRestorePayload] = useState<unknown>(null);

  const pageRows = list.rows;
  const rowsContiguousBySymbol = useMemo(
    () => areLogbookRowsContiguousBySymbol(pageRows),
    [pageRows],
  );
  const showGroupedUi = groupByTicker && rowsContiguousBySymbol;
  const pageCount = list.pageCount;
  const totalCount = list.totalCount;
  const filterTotals = list.filterTotals ?? EMPTY_LOGBOOK_FILTER_TOTALS;
  const safePageIndex = Math.min(pageIndex, Math.max(0, pageCount - 1));
  const rangeStart = totalCount === 0 ? 0 : safePageIndex * pageSize + 1;
  const rangeEnd = Math.min(totalCount, (safePageIndex + 1) * pageSize);

  const filterKey = `${debouncedQuery}|${accountFilters.join(",")}|${yearFilters.join(",")}|${typeFilters.join(",")}|${pageSize}|${effectiveSortBy}|${effectiveSortDir}`;
  const symbolTotalsMap = useMemo(
    () => buildLogbookSymbolTotalsMap(filterTotals.bySymbol ?? []),
    [filterTotals.bySymbol],
  );
  const priorSymbolCounts =
    symbolCarryByPage.get(safePageIndex) ?? EMPTY_SYMBOL_CARRY;
  const groupedSegmentsResult = useMemo(() => {
    if (!showGroupedUi) {
      return {
        segments: [] as ReturnType<
          typeof buildLogbookGroupedSegments
        >["segments"],
        nextPriorSymbolCounts: new Map<string, number>(),
      };
    }
    return buildLogbookGroupedSegments(pageRows, symbolTotalsMap, {
      priorSymbolCounts,
    });
  }, [showGroupedUi, pageRows, symbolTotalsMap, priorSymbolCounts]);
  const groupedSegments = groupedSegmentsResult.segments;

  const prevFilterKey = useRef(filterKey);
  const highlightScrollHandled = useRef(false);
  const fetchRequestId = useRef(0);
  const lastFetchedFilterKey = useRef(filterKey);
  const isSearchPending = search.hintPending;

  const {
    listFilters,
    hasActiveFilters,
    panelActiveCount,
    filtersExpanded,
    toggleFiltersExpanded,
    summaryExpanded,
    toggleSummaryExpanded,
    logbookFilterSummary,
  } = useLogbookTableFilters({
    debouncedQuery,
    accountFilters,
    typeFilters,
    yearFilters,
    hasPanelFiltersOnLoad,
    totalCount,
    filterAccounts,
    logbookCopy,
  });

  const clearFilters = useCallback(() => {
    setQuery("");
    setQuerySyncEpoch((epoch) => epoch + 1);
    if (onClearScopeFilters) {
      onClearScopeFilters();
      return;
    }
    onQueryChange?.("");
    onAccountFiltersChange?.([]);
    onYearFiltersChange?.([]);
    onTypeFiltersChange?.([]);
  }, [
    onAccountFiltersChange,
    onClearScopeFilters,
    onQueryChange,
    onTypeFiltersChange,
    onYearFiltersChange,
  ]);

  const {
    setAccountFilterValue,
    setAccountFiltersValue,
    setYearFiltersValue,
    setTypeFiltersValue,
    accountChipOptions,
  } = useLogbookTableFilterSetters({
    onAccountFiltersChange,
    onYearFiltersChange,
    onTypeFiltersChange,
    filterAccounts,
    accountTransactionCounts,
  });

  const setSortDesc = useCallback((desc: boolean) => {
    setSortDir(desc ? "desc" : "asc");
  }, []);

  const toggleSort = useCallback(
    (column: LogbookSortColumn) => {
      if (groupByTicker && column !== "symbol") return;
      toggleTableSort(
        column,
        sortBy,
        sortDesc,
        setSortBy,
        setSortDesc,
        LOGBOOK_SORT_DEFAULT_DESC,
      );
    },
    [groupByTicker, sortBy, sortDesc, setSortDesc],
  );

  const handleGroupByTickerChange = useCallback(
    (next: boolean) => {
      setGroupByTicker(next);
      setSymbolCarryByPage(new Map());
      if (next) {
        setLoading(true);
        savedSortRef.current = { sortBy, sortDir };
      } else if (savedSortRef.current) {
        setSortBy(savedSortRef.current.sortBy);
        setSortDir(savedSortRef.current.sortDir);
        savedSortRef.current = null;
      }
    },
    [sortBy, sortDir, setGroupByTicker],
  );

  const prevInitialQuery = useRef(initialQuery);
  useEffect(() => {
    if (prevInitialQuery.current === initialQuery) return;
    const previous = prevInitialQuery.current;
    prevInitialQuery.current = initialQuery;
    setQuery((current) => {
      const currentNorm = normalizeLogbookSearchQuery(current) ?? "";
      const previousNorm = normalizeLogbookSearchQuery(previous) ?? "";
      const nextNorm = normalizeLogbookSearchQuery(initialQuery) ?? "";
      // A slower page payload must not erase letters typed since that payload.
      if (currentNorm !== previousNorm && currentNorm !== nextNorm) {
        return current;
      }
      return initialQuery;
    });
    setQuerySyncEpoch((epoch) => epoch + 1);
  }, [initialQuery]);

  useEffect(() => {
    function onPopState() {
      const next =
        normalizeLogbookSearchQuery(
          new URLSearchParams(window.location.search).get("query") ?? "",
        ) ?? "";
      setQuery(next);
      setQuerySyncEpoch((epoch) => epoch + 1);
    }
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    const normalized = normalizeLogbookSearchQuery(debouncedQuery) ?? "";
    const fromUrl = normalizeLogbookSearchQuery(initialQuery) ?? "";
    if (normalized === fromUrl) return;
    onQueryChange?.(debouncedQuery);
  }, [debouncedQuery, initialQuery, onQueryChange]);

  useEffect(() => {
    if (prevFilterKey.current === filterKey) return;
    prevFilterKey.current = filterKey;
    setPageIndex(0);
    setSelectedIds(new Set());
    setSelectMode(false);
    setSymbolCarryByPage(new Map());
  }, [filterKey]);

  const fetchList = useCallback(async () => {
    const requestId = ++fetchRequestId.current;
    const filtersChanged = lastFetchedFilterKey.current !== filterKey;
    const requestPage = filtersChanged ? 1 : safePageIndex + 1;

    // Yield before setState so effect callers aren't "sync setState in effect".
    await Promise.resolve();
    if (requestId !== fetchRequestId.current) return;

    await withBusy(
      setLoading,
      async () => {
        try {
          const data = await fetchLogbookListClient({
            page: requestPage,
            pageSize,
            query: debouncedQuery,
            accountFilters,
            yearFilters,
            typeFilters,
            sortBy: effectiveSortBy,
            sortDir: effectiveSortDir,
          });
          if (requestId !== fetchRequestId.current) return;
          lastFetchedFilterKey.current = filterKey;
          setList(data);
          setPageIndex(Math.max(0, data.page - 1));
        } catch (err) {
          if (requestId !== fetchRequestId.current) return;
          toast.error(logbookCopy.toasts.couldNotLoadPage, {
            description:
              err instanceof Error
                ? localizeError(err.message)
                : logbookCopy.toasts.unknownError,
          });
        }
      },
      { shouldClear: () => requestId === fetchRequestId.current },
    );
  }, [
    filterKey,
    safePageIndex,
    pageSize,
    debouncedQuery,
    accountFilters,
    yearFilters,
    typeFilters,
    effectiveSortBy,
    effectiveSortDir,
    localizeError,
    logbookCopy,
  ]);

  useEffect(() => {
    if (skipNextFetch.current) {
      skipNextFetch.current = false;
      if (!groupByTicker) return;
    }
    void fetchList();
  }, [fetchList, groupByTicker]);

  useEffect(() => {
    if (listVersion === 0) return;
    void fetchList();
  }, [listVersion, fetchList]);

  // Apply optimistic patch during render when version advances (no set-state-in-effect).
  const [appliedOptimisticVersion, setAppliedOptimisticVersion] = useState(0);
  if (
    optimisticPatch &&
    optimisticVersion !== 0 &&
    optimisticVersion !== appliedOptimisticVersion
  ) {
    setAppliedOptimisticVersion(optimisticVersion);
    setList((prev) =>
      applyLogbookListPatch(prev, optimisticPatch, listFilters),
    );
  }

  const pageRowIds = useMemo(() => pageRows.map((row) => row.id), [pageRows]);
  const pageRowById = useMemo(
    () => new Map(pageRows.map((row) => [row.id, row])),
    [pageRows],
  );

  useEffect(() => {
    if (!highlightTransactionId || highlightScrollHandled.current) return;
    if (!pageRowById.has(highlightTransactionId)) return;
    highlightScrollHandled.current = true;
    scrollLogbookTransactionIntoView(highlightTransactionId);
  }, [highlightTransactionId, pageRowById]);

  const allPageSelected =
    pageRows.length > 0 && pageRows.every((row) => selectedIds.has(row.id));
  const somePageSelected = pageRows.some((row) => selectedIds.has(row.id));

  const toggleRow = useCallback(
    (id: string) => {
      const row = pageRowById.get(id);
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      setSelectedRowById((prev) => {
        const next = { ...prev };
        if (id in next) {
          delete next[id];
        } else if (row) {
          next[id] = row;
        }
        return next;
      });
    },
    [pageRowById],
  );

  const togglePageSelection = useCallback(() => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allPageSelected) {
        for (const id of pageRowIds) next.delete(id);
      } else {
        for (const id of pageRowIds) next.add(id);
      }
      return next;
    });
    setSelectedRowById((prev) => {
      const next = { ...prev };
      if (allPageSelected) {
        for (const id of pageRowIds) delete next[id];
      } else {
        for (const id of pageRowIds) {
          const row = pageRowById.get(id);
          if (row) next[id] = row;
        }
      }
      return next;
    });
  }, [allPageSelected, pageRowById, pageRowIds]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
    setSelectedRowById({});
    setBulkDeleteDialogOpen(false);
    setSelectMode(false);
  }, []);

  const toggleSelectMode = useCallback(() => {
    if (selectMode) {
      clearSelection();
      return;
    }
    setSelectMode(true);
  }, [clearSelection, selectMode]);

  const enterSelectMode = useCallback(
    (id: string) => {
      const row = pageRowById.get(id);
      setSelectMode(true);
      setSelectedIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      setSelectedRowById((prev) => {
        if (prev[id] || !row) return prev;
        return { ...prev, [id]: row };
      });
    },
    [pageRowById],
  );

  const { bulkSampleRows, bulkFilterSummary } = useLogbookTableBulkSummary({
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
  });

  const openBulkEditSelected = useCallback(() => {
    setBulkScope("selected");
    setBulkEditOpen(true);
  }, []);

  const openBulkEditFiltered = useCallback(() => {
    setBulkScope("filtered");
    setBulkEditOpen(true);
  }, []);

  const handleBulkIdentifiersApplied = useCallback(
    (_result?: { fleetRebuild?: boolean }) => {
      clearSelection();
      onMutation();
      void fetchList();
    },
    [clearSelection, fetchList, onMutation],
  );

  const openRestorePicker = useCallback(() => {
    restoreInputRef.current?.click();
  }, []);

  const handleRestoreFile = useCallback(
    async (file: File | null) => {
      if (!file) return;
      await withBusy(setRestoring, async () => {
        try {
          const text = await file.text();
          const payload: unknown = JSON.parse(text);
          const data = await captainFetchJson<{ plan?: LogbookRestorePlan }>(
            withHouseholdPersonQuery("/api/logbook/restore"),
            {
              method: "POST",
              body: JSON.stringify({ dryRun: true, payload }),
            },
          );
          if (!data.plan) {
            toast.error(logbookCopy.toasts.couldNotRestore, {
              description: logbookCopy.toasts.unknownError,
            });
            return;
          }
          setRestorePayload(payload);
          setRestorePlan(data.plan);
          setRestoreDialogOpen(true);
        } catch (err) {
          toastCaptainError(logbookCopy.toasts.couldNotRestore, err, {
            fallbackMessage: logbookCopy.toasts.unknownError,
          });
        }
      });
      if (restoreInputRef.current) restoreInputRef.current.value = "";
    },
    [logbookCopy, toastCaptainError],
  );

  const confirmRestore = useCallback(async () => {
    if (!restorePayload) return;
    await withBusy(setRestoring, async () => {
      try {
        const data = await captainFetchJson<{
          transactionsImported?: number;
          accountsCreated?: number;
          transactionsSkipped?: number;
        }>(withHouseholdPersonQuery("/api/logbook/restore"), {
          method: "POST",
          body: JSON.stringify({ dryRun: false, payload: restorePayload }),
        });
        toast.success(logbookCopy.toasts.restored, {
          description: logbookCopy.toasts.restoredDescription(
            data.transactionsImported ?? 0,
            data.accountsCreated ?? 0,
            data.transactionsSkipped ?? 0,
            formatLocale,
          ),
        });
        setRestoreDialogOpen(false);
        setRestorePlan(null);
        setRestorePayload(null);
        onMutation();
        void fetchList();
      } catch (err) {
        toastCaptainError(logbookCopy.toasts.couldNotRestore, err, {
          fallbackMessage: logbookCopy.toasts.unknownError,
        });
      }
    });
  }, [
    restorePayload,
    logbookCopy,
    formatLocale,
    onMutation,
    fetchList,
    toastCaptainError,
  ]);

  const handleBulkDelete = useCallback(async () => {
    const ids = [...selectedIds];
    if (ids.length === 0) return;

    await withBusy(setBulkDeleting, async () => {
      try {
        const data = await captainFetchJson<{ deleted?: number }>(
          withHouseholdPersonQuery("/api/logbook/transactions/bulk-delete"),
          {
            method: "POST",
            body: JSON.stringify({ ids }),
          },
        );
        clearSelection();
        onMutation();
        await fetchList();
        toast.success(logbookCopy.toasts.transactionsRemoved, {
          description: logbookCopy.toasts.deletedDescription(
            data.deleted ?? ids.length,
            formatLocale,
          ),
        });
      } catch (err) {
        toastCaptainError(logbookCopy.toasts.couldNotDeleteTransactions, err, {
          fallbackMessage: logbookCopy.toasts.unknownError,
        });
      }
    });
    setBulkDeleteDialogOpen(false);
  }, [
    selectedIds,
    clearSelection,
    onMutation,
    fetchList,
    formatLocale,
    logbookCopy,
    toastCaptainError,
  ]);

  const goToFirstPage = useCallback(() => {
    setSymbolCarryByPage(new Map());
    setPageIndex(0);
  }, []);

  const goToPreviousPage = useCallback(() => {
    setSymbolCarryByPage(new Map());
    setPageIndex((p) => Math.max(0, p - 1));
  }, []);

  const goToNextPage = useCallback(() => {
    if (groupByTicker && pageRows.length > 0) {
      const { nextPriorSymbolCounts } = buildLogbookGroupedSegments(
        pageRows,
        symbolTotalsMap,
        { priorSymbolCounts },
      );
      if (nextPriorSymbolCounts.size > 0) {
        setSymbolCarryByPage((prev) => {
          const next = new Map(prev);
          next.set(safePageIndex + 1, nextPriorSymbolCounts);
          return next;
        });
      }
    }
    setPageIndex((p) => Math.min(pageCount - 1, p + 1));
  }, [
    groupByTicker,
    pageRows,
    symbolTotalsMap,
    priorSymbolCounts,
    safePageIndex,
    pageCount,
  ]);

  const goToLastPage = useCallback(() => {
    setSymbolCarryByPage(new Map());
    setPageIndex(Math.max(0, pageCount - 1));
  }, [pageCount]);

  return {
    query,
    setQuery,
    search,
    debouncedQuery,
    isSearchPending,
    loading,
    filtersExpanded,
    toggleFiltersExpanded,
    panelActiveCount,
    hasActiveFilters,
    clearFilters,
    totalCount,
    exporting,
    restoring,
    exportLogbook,
    openRestorePicker,
    openBulkEditFiltered,
    selectMode,
    toggleSelectMode,
    logbookFilterSummary,
    setYearFiltersValue,
    accountChipOptions,
    setAccountFiltersValue,
    setTypeFiltersValue,
    groupByTicker,
    handleGroupByTickerChange,
    selectedIds,
    bulkDeleting,
    openBulkEditSelected,
    clearSelection,
    setBulkDeleteDialogOpen,
    bulkDeleteDialogOpen,
    handleBulkDelete,
    restoreInputRef,
    handleRestoreFile,
    restoreDialogOpen,
    setRestoreDialogOpen,
    setRestorePlan,
    setRestorePayload,
    restorePlan,
    confirmRestore,
    filterTotals,
    summaryExpanded,
    toggleSummaryExpanded,
    pageRows,
    enterSelectMode,
    toggleRow,
    setAccountFilterValue,
    showGroupedUi,
    symbolTotalsMap,
    priorSymbolCounts,
    sortBy,
    sortDesc,
    toggleSort,
    allPageSelected,
    somePageSelected,
    togglePageSelection,
    groupedSegments,
    rangeStart,
    rangeEnd,
    safePageIndex,
    pageCount,
    pageSize,
    setPageSize,
    goToFirstPage,
    goToPreviousPage,
    goToNextPage,
    goToLastPage,
    bulkEditOpen,
    bulkScope,
    setBulkScope,
    bulkSampleRows,
    bulkFilterSummary,
    listFilters,
    setBulkEditOpen,
    handleBulkIdentifiersApplied,
  };
}
