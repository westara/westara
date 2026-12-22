"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { SortColumn } from "@/components/captain/budget/budget-inbox-sort-indicator";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetInboxYearSearch } from "@/hooks/use-budget-inbox-year-search";
import { useBudgetOutboxEnabled } from "@/hooks/use-budget-outbox";
import {
  rowsYieldingDiscardedServer,
  type UseBudgetTransactionInboxArgs,
} from "@/hooks/use-budget-transaction-inbox-shared";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import {
  type BudgetBulkDateRange,
  budgetBulkDateRangeIsActive,
  EMPTY_BUDGET_BULK_DATE_RANGE,
  filterBudgetRowsByDateRange,
} from "@/lib/captain/budget/budget-bulk-delete-shared";
import { isBudgetAccountTransferCategory } from "@/lib/captain/budget/budget-categories-shared";
import {
  buildAccountNameByIdMap,
  buildAccountOwnerByIdMap,
  buildBudgetImportSourceDisplay,
} from "@/lib/captain/budget/budget-import-source-display-shared";
import {
  applyBudgetInboxRowSeed,
  applyBudgetInboxScopedSeed,
  type BudgetInboxScopedList,
  budgetInboxCategoryScopedMatchesSeed,
  budgetInboxScopedCacheKey,
  budgetInboxSignedTotal,
  filterBudgetInboxByCategory,
  filterBudgetTransactionsByView,
  groupBudgetInboxRowsByDay,
  mergeBudgetInboxRow,
  mergeBudgetInboxSplitGroup,
  mergeSavedRowIntoScopedCache,
  mergeSavedSplitGroupIntoScopedCache,
  removeIdFromScopedCache,
  resolveBudgetInboxScopedList,
  resolveBudgetInboxTitleKind,
  seedScopedCacheIfAbsent,
} from "@/lib/captain/budget/budget-inbox-list-shared";
import {
  BUDGET_INBOX_PAGE_SIZE_OPTIONS,
  buildBudgetInboxPageCount,
  DEFAULT_BUDGET_INBOX_PAGE_SIZE,
  shouldShowBudgetInboxPagination,
  sliceBudgetInboxPage,
} from "@/lib/captain/budget/budget-inbox-pagination-shared";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import {
  BUDGET_INBOX_SEARCH_QUERY,
  filterBudgetTransactionsBySearch,
  normalizeBudgetInboxSearchQuery,
} from "@/lib/captain/budget/budget-inbox-search-shared";
import {
  deleteBudgetTransactionWithOutbox,
  removeBudgetOutboxDeleteForId,
} from "@/lib/captain/budget/budget-outbox-client";
import {
  BUDGET_OUTBOX_DISCARDED_EVENT,
  BUDGET_OUTBOX_FLUSHED_EVENT,
  type BudgetOutboxDiscardedDetail,
} from "@/lib/captain/budget/budget-outbox-shared";
import {
  defaultMonthForSpendCreate,
  isBudgetSpendMonthAll,
} from "@/lib/captain/budget/budget-period-shared";
import { getBudgetSplitGroupClient } from "@/lib/captain/budget/budget-split-client-shared";
import { budgetInboxEditIdentityId } from "@/lib/captain/budget/budget-split-shared";
import {
  createBudgetTransactionClient,
  fetchBudgetTransactionsPage,
} from "@/lib/captain/budget/budget-transactions-client-shared";
import {
  appendBudgetTransactionPages,
  type BudgetTransactionRow,
  needsServerCategoryScopedTransactions,
} from "@/lib/captain/budget/budget-transactions-shared";
import { formatMonthLong } from "@/lib/captain/core/formatters";
import { CAPTAIN_SEARCH_REMOTE_DELAY_MS } from "@/lib/captain/core/search-draft-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useBudgetTransactionInbox({
  initialRows,
  initialHasMore = false,
  initialCursor = null,
  initialCategoryScoped = null,
  year,
  month,
  categoryFilter,
  accountId = null,
  flowFilter = "all",
  offPlanOnly = false,
  offPlanCategories,
  onEntriesChanged,
  onYearPageAppend,
}: UseBudgetTransactionInboxArgs) {
  const copy = useFamilyWealthCopy();
  const budgetCopy = useBudgetCopy();
  const { categoryLabel, categoryHint } = budgetCopy;
  const spend = budgetCopy.spendPage;
  const inbox = budgetCopy.inbox;
  const summaryCopy = budgetCopy.categorySummary;
  const { signed, formatLocale } = useFormatBaseMoney();
  const yearAll = isBudgetSpendMonthAll(month);
  const categoryScoped = needsServerCategoryScopedTransactions({
    yearAll,
    category: categoryFilter,
  });
  const scopedCategory = categoryScoped ? (categoryFilter ?? null) : null;
  const sheetMonth = yearAll
    ? defaultMonthForSpendCreate({ year, month })
    : month;
  const monthLabel = useMemo(() => {
    if (yearAll || typeof month !== "number") return String(year);
    return formatMonthLong(month, formatLocale);
  }, [formatLocale, month, year, yearAll]);
  const inboxTitleKind = resolveBudgetInboxTitleKind({
    flowFilter,
    offPlanOnly,
    category: categoryFilter,
  });
  // A category drill-down must name the category, not just "Ausgaben".
  const inboxTitleScope =
    inboxTitleKind === "transfer" || categoryFilter?.trim()
      ? categoryLabel(categoryFilter ?? "")
      : inboxTitleKind === "income"
        ? budgetCopy.flowLabel("income")
        : inboxTitleKind === "expense"
          ? budgetCopy.flowLabel("expense")
          : inboxTitleKind === "offPlan"
            ? summaryCopy.filterOffPlan
            : spend.transactionsNoun;
  const inboxTitle = yearAll
    ? spend.transactionsTitleScopedYear(inboxTitleScope, year)
    : spend.transactionsTitleScoped(inboxTitleScope, monthLabel);
  const { push } = useUndoStack();
  const outboxEnabled = useBudgetOutboxEnabled();
  const { toastCaptainError } = useCaptainErrorToast();

  const seededScoped = budgetInboxCategoryScopedMatchesSeed(
    initialCategoryScoped,
    scopedCategory,
  )
    ? initialCategoryScoped
    : null;

  const [periodRows, setPeriodRows] = useState(initialRows);
  const [periodHasMore, setPeriodHasMore] = useState(initialHasMore);
  const [periodCursor, setPeriodCursor] = useState<string | null>(
    initialCursor,
  );

  const [scopedByCategory, setScopedByCategory] = useState<
    Map<string, BudgetInboxScopedList>
  >(() => {
    const map = new Map<string, BudgetInboxScopedList>();
    if (seededScoped) {
      map.set(budgetInboxScopedCacheKey(year, seededScoped.category), {
        category: seededScoped.category,
        year,
        rows: seededScoped.rows,
        hasMore: seededScoped.hasMore,
        nextCursor: seededScoped.nextCursor,
      });
    }
    return map;
  });
  const [saveGen, setSaveGen] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const justSavedRef = useRef(new Map<string, BudgetTransactionRow>());
  const discardedServerRef = useRef(
    new Map<string, BudgetOutboxDiscardedDetail>(),
  );

  const scopedResolved = resolveBudgetInboxScopedList({
    cache: scopedByCategory,
    year,
    category: scopedCategory,
    ssrSeed: seededScoped,
    allowSsrSeed: saveGen === 0,
  });
  const scopedList = scopedResolved.list;
  const scopedLoading = Boolean(categoryScoped && scopedResolved.loading);

  const rows = useMemo(() => {
    if (!categoryScoped) return periodRows;
    return scopedList?.rows ?? [];
  }, [categoryScoped, periodRows, scopedList]);
  const hasMore = categoryScoped
    ? (scopedList?.hasMore ?? false)
    : periodHasMore;
  const nextCursor = categoryScoped
    ? (scopedList?.nextCursor ?? null)
    : periodCursor;

  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<"create" | "edit">("create");
  const [activeRow, setActiveRow] = useState<BudgetTransactionRow | null>(null);
  const [confirmDelete, setConfirmDelete] =
    useState<BudgetTransactionRow | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageSize, setPageSize] = useState(DEFAULT_BUDGET_INBOX_PAGE_SIZE);
  const searchParams = useSearchParams();
  const initialSearch = normalizeBudgetInboxSearchQuery(
    searchParams.get(BUDGET_INBOX_SEARCH_QUERY),
  );
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const inboxSearch = useCaptainSearchQuery(searchQuery, {
    onDraft: setSearchQuery,
    remoteDelayMs: CAPTAIN_SEARCH_REMOTE_DELAY_MS,
  });
  const [sortColumn, setSortColumn] = useState<SortColumn>("date");
  const [sortDesc, setSortDesc] = useState(true);
  const [dateRange, setDateRange] = useState<BudgetBulkDateRange>(
    EMPTY_BUDGET_BULK_DATE_RANGE,
  );
  const hasDateRange = budgetBulkDateRangeIsActive(dateRange);

  const [accountNameById, setAccountNameById] = useState<Map<string, string>>(
    () => new Map(),
  );
  const [accountOwnerById, setAccountOwnerById] = useState<Map<string, string>>(
    () => new Map(),
  );

  useEffect(() => {
    let cancelled = false;
    void fetchAccountsSettingsClient()
      .then((accounts) => {
        if (cancelled) return;
        setAccountNameById(buildAccountNameByIdMap(accounts));
        setAccountOwnerById(buildAccountOwnerByIdMap(accounts));
      })
      .catch(() => {
        // optional — Account column still shows notes without names
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const personKey = searchParams.get("person") ?? "me";
  const periodKey = `${year}-${month}`;
  const scopeKey = `${periodKey}::${personKey}::${accountId ?? ""}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  if (prevScopeKey !== scopeKey) {
    setPrevScopeKey(scopeKey);
    setSortColumn("date");
    setSortDesc(true);
    setPageIndex(0);
    setDateRange(EMPTY_BUDGET_BULK_DATE_RANGE);
    setScopedByCategory(new Map());
    setSaveGen(0);
  }

  const [prevInitialScoped, setPrevInitialScoped] = useState(
    initialCategoryScoped,
  );
  if (initialCategoryScoped !== prevInitialScoped) {
    setPrevInitialScoped(initialCategoryScoped);
    if (saveGen === 0 && initialCategoryScoped) {
      const seedList: BudgetInboxScopedList = {
        category: initialCategoryScoped.category,
        year,
        rows: initialCategoryScoped.rows,
        hasMore: initialCategoryScoped.hasMore,
        nextCursor: initialCategoryScoped.nextCursor,
      };
      setScopedByCategory((prev) => seedScopedCacheIfAbsent(prev, seedList));
    }
  }

  const [searchReload, setSearchReload] = useState(0);
  const yearSearch = useBudgetInboxYearSearch({
    enabled: yearAll,
    year,
    accountId,
    category: categoryScoped ? categoryFilter : null,
    personKey,
    remoteQuery: inboxSearch.remoteQuery,
    reloadToken: searchReload,
    onError: (message) => toast.error(message),
  });
  const draftNorm = normalizeBudgetInboxSearchQuery(searchQuery);
  const remoteNorm = normalizeBudgetInboxSearchQuery(inboxSearch.remoteQuery);
  const searchLoading =
    yearAll &&
    draftNorm.length > 0 &&
    (draftNorm !== remoteNorm || yearSearch.blocking);
  const showRemote =
    yearAll &&
    remoteNorm.length > 0 &&
    draftNorm === remoteNorm &&
    !yearSearch.blocking;

  const filterKey = `${categoryFilter ?? ""}::${accountId ?? ""}::${flowFilter}::${offPlanOnly ? "1" : "0"}::${inboxSearch.deferredQuery}::${dateRange.from}::${dateRange.to}`;
  const [prevFilterKey, setPrevFilterKey] = useState(filterKey);
  if (prevFilterKey !== filterKey) {
    setPrevFilterKey(filterKey);
    setPageIndex(0);
  }

  function toggleSort(column: SortColumn) {
    if (sortColumn === column) {
      setSortDesc(!sortDesc);
    } else {
      setSortColumn(column);
      setSortDesc(column === "date" || column === "amount");
    }
    setPageIndex(0);
  }

  function getSortLabel(column: SortColumn) {
    switch (column) {
      case "date":
        return spend.tableDate;
      case "payee":
        return spend.counterpartColumn(flowFilter);
      case "category":
        return spend.tableCategory;
      case "importNote":
        return spend.tableImportNote;
      case "amount":
        return spend.tableAmount;
    }
  }

  const listSource = useMemo(
    () => (searchLoading ? [] : showRemote ? yearSearch.rows : rows),
    [rows, searchLoading, showRemote, yearSearch.rows],
  );

  const categoryFiltered = useMemo(
    () => filterBudgetInboxByCategory(listSource, categoryFilter),
    [listSource, categoryFilter],
  );

  const accountFiltered = useMemo(() => {
    if (!accountId) return categoryFiltered;
    return categoryFiltered.filter((row) => row.accountId === accountId);
  }, [accountId, categoryFiltered]);

  const viewFiltered = useMemo(
    () =>
      filterBudgetRowsByDateRange(
        filterBudgetTransactionsByView(accountFiltered, {
          flowFilter,
          offPlanOnly,
          offPlanCategories,
        }),
        dateRange,
      ),
    [accountFiltered, flowFilter, offPlanOnly, offPlanCategories, dateRange],
  );

  const filtered = useMemo(() => {
    if (showRemote) return viewFiltered;
    return filterBudgetTransactionsBySearch(
      viewFiltered,
      inboxSearch.deferredQuery,
      {
        categoryLabel,
        accountLabel: (id) => (id ? (accountNameById.get(id) ?? null) : null),
      },
    );
  }, [
    showRemote,
    viewFiltered,
    inboxSearch.deferredQuery,
    categoryLabel,
    accountNameById,
  ]);

  const importSourceForRow = useCallback(
    (row: BudgetTransactionRow) =>
      buildBudgetImportSourceDisplay({
        accountId: row.accountId,
        importNote: row.importNote,
        importHash: row.importHash,
        accountNameById,
        accountOwnerById,
      }),
    [accountNameById, accountOwnerById],
  );

  const sortedRows = useMemo(() => {
    const list = [...filtered];
    list.sort((a, b) => {
      let cmp = 0;
      if (sortColumn === "date") {
        cmp = a.date.localeCompare(b.date);
        if (cmp === 0) cmp = a.createdAt.localeCompare(b.createdAt);
        if (cmp === 0) cmp = a.id.localeCompare(b.id);
      } else if (sortColumn === "payee") {
        const payeeKey = (row: BudgetTransactionRow) =>
          budgetInboxPayeeDisplay(row.payee, {
            imported: Boolean(row.importHash?.trim()),
            bankPayee: row.bankPayee,
          }).title ||
          row.payee ||
          "";
        cmp = payeeKey(a).localeCompare(payeeKey(b), formatLocale);
      } else if (sortColumn === "category") {
        cmp = categoryLabel(a.category).localeCompare(
          categoryLabel(b.category),
          formatLocale,
        );
      } else if (sortColumn === "importNote") {
        const key = (r: BudgetTransactionRow) =>
          importSourceForRow(r).title ?? r.importNote ?? "";
        cmp = key(a).localeCompare(key(b), formatLocale);
      } else if (sortColumn === "amount") {
        cmp = a.amount - b.amount;
      }
      return sortDesc ? -cmp : cmp;
    });
    return list;
  }, [
    filtered,
    sortColumn,
    sortDesc,
    categoryLabel,
    formatLocale,
    importSourceForRow,
  ]);

  const pageCount = buildBudgetInboxPageCount(sortedRows.length, pageSize);
  const safePageIndex = Math.min(pageIndex, Math.max(0, pageCount - 1));
  // A month lists every booking under its day; only the year view pages.
  const { pageRows, rangeStart, rangeEnd } = useMemo(
    () =>
      yearAll
        ? sliceBudgetInboxPage(sortedRows, safePageIndex, pageSize)
        : {
            pageRows: sortedRows,
            rangeStart: sortedRows.length === 0 ? 0 : 1,
            rangeEnd: sortedRows.length,
          },
    [sortedRows, safePageIndex, pageSize, yearAll],
  );

  const showPagination =
    yearAll && shouldShowBudgetInboxPagination(sortedRows.length);
  const dayGroups = useMemo(
    () =>
      sortColumn === "date"
        ? groupBudgetInboxRowsByDay(pageRows, {
            includeTransfers: isBudgetAccountTransferCategory(
              categoryFilter ?? "",
            ),
          })
        : null,
    [categoryFilter, pageRows, sortColumn],
  );
  const hasActiveSearch = Boolean(normalizeBudgetInboxSearchQuery(searchQuery));

  const { total: filteredSignedTotal, excludedTransferCount } = useMemo(
    () =>
      budgetInboxSignedTotal(filtered, {
        includeTransfers: isBudgetAccountTransferCategory(categoryFilter ?? ""),
      }),
    [categoryFilter, filtered],
  );
  const sumTransferNote =
    excludedTransferCount > 0
      ? spend.tableSumExclTransfers(excludedTransferCount)
      : null;

  const liveSummary = sumTransferNote
    ? `${spend.transactionsLiveSummary(filtered.length, signed(filteredSignedTotal))} · ${sumTransferNote}`
    : spend.transactionsLiveSummary(
        filtered.length,
        signed(filteredSignedTotal),
      );
  const sumFormatted = signed(filteredSignedTotal);
  const sumAmountClass =
    filteredSignedTotal === 0
      ? "text-muted-foreground"
      : filteredSignedTotal > 0
        ? "text-[var(--captain-gold)]/85"
        : "text-[var(--captain-crimson)]/85";
  const listHasMore = showRemote
    ? yearSearch.hasMore
    : searchLoading
      ? false
      : hasMore;
  const listCursor = showRemote
    ? yearSearch.nextCursor
    : searchLoading
      ? null
      : nextCursor;
  const sumIsPartial = yearAll && listHasMore;

  const refreshBudgetEntries = useCallback(() => {
    onEntriesChanged?.();
  }, [onEntriesChanged]);

  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  const [prevInitialHasMore, setPrevInitialHasMore] = useState(initialHasMore);
  const [prevInitialCursor, setPrevInitialCursor] = useState(initialCursor);
  if (
    initialRows !== prevInitialRows ||
    initialHasMore !== prevInitialHasMore ||
    initialCursor !== prevInitialCursor
  ) {
    setPrevInitialRows(initialRows);
    setPrevInitialHasMore(initialHasMore);
    setPrevInitialCursor(initialCursor);
    setPeriodRows((prev) =>
      applyBudgetInboxRowSeed(
        initialRows,
        rowsYieldingDiscardedServer(prev, discardedServerRef.current),
        [...justSavedRef.current.values()].filter(
          (row) => !discardedServerRef.current.has(row.id),
        ),
      ),
    );
    setPeriodHasMore(initialHasMore);
    setPeriodCursor(initialCursor);
  }

  useEffect(() => {
    if (!scopeKey) return;
    justSavedRef.current.clear();
    discardedServerRef.current.clear();
  }, [scopeKey]);

  useEffect(() => {
    if (!scopedCategory) return;

    let cancelled = false;
    const category = scopedCategory;

    void (async () => {
      try {
        const page = await fetchBudgetTransactionsPage({
          year,
          category,
          accountId,
          person: personKey === "me" ? null : personKey,
        });
        if (cancelled) return;
        const overlay = [...justSavedRef.current.values()].filter(
          (row) => !discardedServerRef.current.has(row.id),
        );
        setScopedByCategory((prev) => {
          const key = budgetInboxScopedCacheKey(year, category);
          const local = prev.get(key)?.rows ?? [];
          const next = new Map(prev);
          next.set(key, {
            category,
            year,
            rows: applyBudgetInboxScopedSeed(page.rows, local, overlay, {
              year,
              month,
              enforceCategory: category,
              enforceAccountId: accountId,
            }),
            hasMore: page.hasMore,
            nextCursor: page.nextCursor,
          });
          return next;
        });
      } catch (error) {
        if (cancelled) return;
        toast.error(
          error instanceof Error
            ? error.message
            : spend.transactionsLoadMoreError,
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    accountId,
    month,
    scopedCategory,
    year,
    personKey,
    spend.transactionsLoadMoreError,
  ]);

  async function loadMoreYearTransactions(options?: { keepPage?: boolean }) {
    if (!yearAll || loadingMore) return;
    if (showRemote) {
      if (!yearSearch.hasMore || !yearSearch.nextCursor) return;
      await withBusy(setLoadingMore, async () => {
        try {
          const meta = await yearSearch.loadMore();
          if (!meta) return;
          const nextPageCount = buildBudgetInboxPageCount(
            meta.rowCount,
            pageSize,
          );
          if (!options?.keepPage) setPageIndex(Math.max(0, nextPageCount - 1));
        } catch (error) {
          toast.error(
            error instanceof Error
              ? error.message
              : spend.transactionsLoadMoreError,
          );
        }
      });
      return;
    }
    if (!hasMore || !nextCursor) return;
    await withBusy(setLoadingMore, async () => {
      try {
        const page = await fetchBudgetTransactionsPage({
          year,
          cursor: nextCursor,
          category: categoryScoped ? scopedCategory : undefined,
          accountId,
          person: personKey === "me" ? null : personKey,
        });
        const meta = {
          hasMore: page.hasMore,
          nextCursor: page.nextCursor,
        };
        if (categoryScoped && scopedCategory) {
          const category = scopedCategory;
          setScopedByCategory((prev) => {
            const key = budgetInboxScopedCacheKey(year, category);
            const baseRows = prev.get(key)?.rows ?? rows;
            const next = new Map(prev);
            next.set(key, {
              category,
              year,
              rows: appendBudgetTransactionPages(baseRows, page.rows),
              hasMore: meta.hasMore,
              nextCursor: meta.nextCursor,
            });
            return next;
          });
          const nextPageCount = buildBudgetInboxPageCount(
            appendBudgetTransactionPages(rows, page.rows).length,
            pageSize,
          );
          if (!options?.keepPage) setPageIndex(Math.max(0, nextPageCount - 1));
        } else {
          onYearPageAppend?.(page.rows, meta);
          const nextRows = appendBudgetTransactionPages(periodRows, page.rows);
          setPeriodRows(nextRows);
          setPeriodHasMore(meta.hasMore);
          setPeriodCursor(meta.nextCursor);
          const nextPageCount = buildBudgetInboxPageCount(
            nextRows.length,
            pageSize,
          );
          if (!options?.keepPage) setPageIndex(Math.max(0, nextPageCount - 1));
        }
      } catch (error) {
        toast.error(
          error instanceof Error
            ? error.message
            : spend.transactionsLoadMoreError,
        );
      }
    });
  }

  useEffect(() => {
    function syncAfterFlush() {
      refreshBudgetEntries();
    }
    function onDiscarded(event: Event) {
      const detail = (event as CustomEvent<BudgetOutboxDiscardedDetail>).detail;
      if (!detail?.id) return;
      justSavedRef.current.delete(detail.id);
      discardedServerRef.current.set(detail.id, detail);
      setSaveGen((n) => n + 1);
      setPeriodRows((prev) =>
        rowsYieldingDiscardedServer(prev, discardedServerRef.current),
      );
      setScopedByCategory((prev) => {
        if (prev.size === 0) return prev;
        const next = new Map(prev);
        for (const [key, list] of next) {
          next.set(key, {
            ...list,
            rows: rowsYieldingDiscardedServer(
              list.rows,
              discardedServerRef.current,
            ),
          });
        }
        return next;
      });
      refreshBudgetEntries();
    }
    window.addEventListener(BUDGET_OUTBOX_FLUSHED_EVENT, syncAfterFlush);
    window.addEventListener(BUDGET_OUTBOX_DISCARDED_EVENT, onDiscarded);
    return () => {
      window.removeEventListener(BUDGET_OUTBOX_FLUSHED_EVENT, syncAfterFlush);
      window.removeEventListener(BUDGET_OUTBOX_DISCARDED_EVENT, onDiscarded);
    };
  }, [refreshBudgetEntries]);

  function openEdit(row: BudgetTransactionRow) {
    const person = personKey === "me" ? null : personKey;
    const identityId = budgetInboxEditIdentityId(row);
    setSheetMode("edit");
    if (identityId && identityId !== row.id) {
      void getBudgetSplitGroupClient(identityId, person)
        .then((group) => {
          setActiveRow(group.identity);
          setSheetOpen(true);
        })
        .catch((error: unknown) => {
          toastCaptainError(budgetCopy.toast.couldNotSave, error);
        });
      return;
    }
    setActiveRow(row);
    setSheetOpen(true);
  }

  function mergeRow(
    saved: BudgetTransactionRow,
    group?: { legs: readonly BudgetTransactionRow[] },
  ) {
    if (group) {
      for (const [id, row] of justSavedRef.current) {
        if (id === saved.id || row.splitParentId === saved.id) {
          justSavedRef.current.delete(id);
        }
      }
      justSavedRef.current.set(saved.id, saved);
      for (const leg of group.legs) {
        justSavedRef.current.set(leg.id, leg);
      }
    } else {
      justSavedRef.current.set(saved.id, saved);
    }
    setSaveGen((n) => n + 1);
    setSearchReload((n) => n + 1);
    setActiveRow((current) =>
      current && current.id === saved.id ? saved : current,
    );
    const mergeScope = {
      year,
      month,
      enforceCategory: null as string | null,
      enforceAccountId: accountId,
    };
    setPeriodRows((prev) =>
      group
        ? mergeBudgetInboxSplitGroup(
            prev,
            { identity: saved, legs: group.legs },
            mergeScope,
          )
        : mergeBudgetInboxRow(prev, saved, mergeScope),
    );
    if (categoryScoped) {
      setScopedByCategory((prev) => {
        let next = group
          ? mergeSavedSplitGroupIntoScopedCache(prev, saved, group.legs, {
              year,
              month,
              enforceAccountId: accountId,
            })
          : mergeSavedRowIntoScopedCache(prev, saved, {
              year,
              month,
              enforceAccountId: accountId,
            });
        if (scopedCategory) {
          const key = budgetInboxScopedCacheKey(year, scopedCategory);
          if (!next.has(key)) {
            next = new Map(next);
            const seedRows = group
              ? mergeBudgetInboxSplitGroup(
                  rows,
                  { identity: saved, legs: group.legs },
                  {
                    year,
                    month,
                    enforceCategory: scopedCategory,
                    enforceAccountId: accountId,
                  },
                )
              : mergeBudgetInboxRow(rows, saved, {
                  year,
                  month,
                  enforceCategory: scopedCategory,
                  enforceAccountId: accountId,
                });
            next.set(key, {
              category: scopedCategory,
              year,
              rows: seedRows,
              hasMore,
              nextCursor,
            });
          }
        }
        return next;
      });
    }
    // Let the merged row paint before spend refresh can seed a stale GET.
    setTimeout(() => refreshBudgetEntries(), 0);
  }

  /** Drop rows after a delete (one or a bulk): one state pass, one refresh. */
  function removeRows(ids: readonly string[]) {
    if (ids.length === 0) return;
    const gone = new Set(ids);
    for (const id of gone) justSavedRef.current.delete(id);
    setSaveGen((n) => n + 1);
    setSearchReload((n) => n + 1);
    setPeriodRows((prev) => prev.filter((r) => !gone.has(r.id)));
    setScopedByCategory((prev) => {
      let next = prev;
      for (const id of gone) next = removeIdFromScopedCache(next, id);
      return next;
    });
    refreshBudgetEntries();
  }

  function removeRow(id: string) {
    removeRows([id]);
  }

  async function handleDelete(row: BudgetTransactionRow) {
    try {
      const deleted = await deleteBudgetTransactionWithOutbox(row.id, {
        useOutbox: outboxEnabled,
        prior: row,
      });
      removeRow(row.id);
      const accountId = deleted.accountId;
      if (!accountId) {
        toast.message(budgetCopy.inbox.toastRemovedUnlinked);
        return;
      }
      push({
        id: crypto.randomUUID(),
        label: inbox.undoDeleteLabel(
          budgetInboxPayeeDisplay(row.payee, {
            imported: Boolean(row.importHash?.trim()),
            bankPayee: row.bankPayee,
          }).title ||
            row.payee ||
            categoryLabel(row.category),
        ),
        payload: deleted,
        undo: async () => {
          const queued = await removeBudgetOutboxDeleteForId(deleted.id);
          if (queued) {
            mergeRow(deleted);
            return;
          }
          const recreated = await createBudgetTransactionClient({
            date: deleted.date,
            payee: deleted.payee,
            amount: deleted.amount,
            flow: deleted.flow,
            category: deleted.category,
            notes: deleted.notes,
            importHash: deleted.importHash,
            importNote: deleted.importNote,
            cleared: deleted.cleared,
            accountId,
          });
          mergeRow(recreated);
        },
        redo: async () => {
          await deleteBudgetTransactionWithOutbox(deleted.id, {
            useOutbox: outboxEnabled,
            prior: deleted,
          });
          removeRow(deleted.id);
        },
      });
      if (outboxEnabled && !navigator.onLine) {
        toast.message(budgetCopy.inbox.toastQueuedRemoval);
      }
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : budgetCopy.inbox.toastCouldNotRemove,
      );
    }
  }

  function requestDelete(row: BudgetTransactionRow) {
    setConfirmDelete(row);
  }

  const hasViewFilter =
    Boolean(categoryFilter) ||
    flowFilter !== "all" ||
    offPlanOnly ||
    hasDateRange ||
    Boolean(accountId);
  const isBaseEmpty =
    viewFiltered.length === 0 && !scopedLoading && !searchLoading;
  const isSearchEmpty =
    !scopedLoading &&
    !searchLoading &&
    hasActiveSearch &&
    filtered.length === 0;
  const filteredCategoryLabel = categoryFilter
    ? categoryLabel(categoryFilter)
    : null;
  const isFilteredEmpty =
    !scopedLoading &&
    !hasActiveSearch &&
    hasViewFilter &&
    viewFiltered.length === 0;

  return {
    copy,
    spend,
    inbox,
    summaryCopy,
    categoryLabel,
    categoryHint,
    formatLocale,
    yearAll,
    sheetMonth,
    inboxTitle,
    scopedLoading,
    searchLoading,
    hasMore: listHasMore,
    nextCursor: listCursor,
    loadingMore,
    rows: listSource,
    sheetOpen,
    setSheetOpen,
    sheetMode,
    activeRow,
    confirmDelete,
    setConfirmDelete,
    pageIndex,
    setPageIndex,
    pageSize,
    setPageSize,
    searchQuery,
    setSearchQuery,
    searchComposition: inboxSearch.compositionProps,
    sortColumn,
    setSortColumn,
    sortDesc,
    setSortDesc,
    toggleSort,
    getSortLabel,
    importSourceForRow,
    accountNameById,
    sortedRows,
    pageRows,
    dayGroups,
    rangeStart,
    rangeEnd,
    pageCount,
    safePageIndex,
    showPagination,
    hasActiveSearch,
    liveSummary,
    sumFormatted,
    sumAmountClass,
    sumIsPartial,
    sumTransferNote,
    loadMoreYearTransactions,
    openEdit,
    mergeRow,
    removeRow,
    removeRows,
    dateRange,
    setDateRange,
    hasDateRange,
    handleDelete,
    requestDelete,
    isBaseEmpty,
    isSearchEmpty,
    isFilteredEmpty,
    filteredCategoryLabel,
    pageSizeOptions: BUDGET_INBOX_PAGE_SIZE_OPTIONS,
  };
}

export type {
  UseBudgetTransactionInboxArgs,
  YearPageAppendMeta,
} from "@/hooks/use-budget-transaction-inbox-shared";
