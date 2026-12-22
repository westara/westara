"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FleetAnswerHero } from "@/components/captain/fleet/fleet-answer-hero";
import {
  buildFleetReportPdfLabels,
  type FleetPageClientProps,
  rowsWithWeight,
} from "@/components/captain/fleet/fleet-page-client-shared";
import { FleetPageToolbar } from "@/components/captain/fleet/fleet-page-toolbar";
import { FleetSegmentedView } from "@/components/captain/fleet/fleet-segmented-view";
import {
  StatementSheet,
  type StatementSheetTarget,
} from "@/components/captain/fleet/statement-sheet";
import { FleetEmptyState } from "@/components/captain/fleet-empty-state";
import { FleetStatusStrip } from "@/components/captain/fleet-status-strip";
import { HoldingLogoCredit } from "@/components/captain/holdings/holding-logo";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useFleetDataRefresh } from "@/hooks/use-fleet-data-refresh";
import { useMarketFreshnessSummary } from "@/hooks/use-market-freshness-summary";
import { isStatementBookDepot } from "@/lib/captain/accounts/accounts-settings-shared";
import { downloadCsv, fleetRowsToCsv } from "@/lib/captain/core/csv-export";
import { resolveHasPortfolioAccount } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  clearFleetScopeUrlParams,
  encodeCommaSeparated,
  hasLogbookAccountsInUrl,
  parseLogbookAccountIdsFromParams,
} from "@/lib/captain/core/multi-filter-shared";
import {
  type FleetAssetClassFilter,
  type FleetFilterSummary,
  shouldRetainNeedsFeedFilter,
  shouldRetainPreciousMetalFilter,
} from "@/lib/captain/fleet/fleet-filter-collapsible-shared";
import { collectActiveFxPairs } from "@/lib/captain/fleet/fleet-fx-pairs-shared";
import { fleetAllocationSegments } from "@/lib/captain/fleet/fleet-hero-shared";
import {
  publishFleetPageFreshness,
  resetFleetPageFreshness,
} from "@/lib/captain/fleet/fleet-page-freshness-store";
import { loadFleetReportPdf } from "@/lib/captain/fleet/fleet-report-pdf-lazy";
import {
  applyHoldingNicknameToFleetRows,
  applySavedInstrumentToFleetRows,
  computeFleetTotals,
  countFleetPreciousMetalRows,
  countFleetReconcileDrift,
  countFleetRowsNeedingFeed,
  type FleetRow,
  type FleetViewMode,
  filterFleetRows,
  mergeFleetRowsById,
  parseFleetNeedsFeedFromParams,
  parseFleetPreciousMetalFromParams,
  parseFleetViewMode,
  partitionFleetRows,
  resolveFleetSleeveTab,
  sumFleetMarketValue,
} from "@/lib/captain/fleet/fleet-shared";
import { writeFleetSleeveViewPreference } from "@/lib/captain/fleet/fleet-sleeve-preference-shared";
import {
  holdingLogoIsRemote,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import {
  mergeUserInstrumentLists,
  type SavedInstrumentMark,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import { listStatementSleevesClient } from "@/lib/captain/statements/statement-client";
import {
  buildStatementLines,
  filterStatementLines,
  statementBaseTotals,
} from "@/lib/captain/statements/statement-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import {
  usePositionMetadata,
  usePositionMetadataEvents,
} from "@/providers/position-metadata-provider";

export function FleetPageClient({
  initialRows,
  initialAccounts,
  baseCurrency,
  fxAsOf,
  fxStale = false,
  fxReferenceDate = null,
  fxRateInfo,
  highlightSymbol,
  initialAccountIds = [],
  initialStatements = [],
}: FleetPageClientProps) {
  const router = useRouter();
  const fleetCopy = useFleetCopy();
  const { locale } = useCaptainLocale();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState(initialRows);
  const [statements, setStatements] = useState(initialStatements);
  const [statementTarget, setStatementTarget] =
    useState<StatementSheetTarget | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const refreshFleetData = useFleetDataRefresh({
    setRows,
    serverRows: initialRows,
  });
  const [accounts, setAccounts] = useState(initialAccounts);
  // Handler-only overlay after feed save — not rendered, so ref avoids redraws.
  // SSR known instruments stay in props; client saves merge at resolve time.
  const savedInstrumentsRef = useRef<UserInstrumentRow[]>([]);
  const { openConfigureFeed } = usePositionMetadata();
  const [search, setSearch] = useState("");
  const fleetSearch = useCaptainSearchQuery(search, { onDraft: setSearch });
  const appliedSearch = fleetSearch.deferredQuery;
  const [assetClassFilter, setAssetClassFilter] =
    useState<FleetAssetClassFilter>("all");
  const [needsFeedFilter, setNeedsFeedFilter] = useState(() =>
    parseFleetNeedsFeedFromParams(searchParams),
  );
  const [preciousMetalFilter, setPreciousMetalFilter] = useState(() =>
    parseFleetPreciousMetalFromParams(searchParams),
  );
  const [viewMode, setViewMode] = useState<FleetViewMode>(() =>
    parseFleetViewMode(searchParams, highlightSymbol),
  );

  const totals = useMemo(() => {
    const base = computeFleetTotals(rows);
    return { ...base, totalAum: base.marketValue };
  }, [rows]);

  const freshnessRows = useMemo(
    () =>
      rows.map((row) => ({
        priceUpdatedAt: row.priceUpdatedAt,
        priceFeedStatus: row.priceFeedStatus,
      })),
    [rows],
  );
  const activeFxPairs = useMemo(
    () => collectActiveFxPairs(rows, baseCurrency).pairs,
    [baseCurrency, rows],
  );
  const liveFreshness = useMarketFreshnessSummary(freshnessRows, {
    fxAsOf,
    fxStale,
    fxReferenceDate,
    hasFxPairs: activeFxPairs.length > 0,
  });

  useEffect(() => {
    publishFleetPageFreshness(liveFreshness, activeFxPairs, fxRateInfo);
  }, [activeFxPairs, fxRateInfo, liveFreshness]);

  useEffect(() => {
    return () => resetFleetPageFreshness();
  }, []);

  const displayRows = useMemo(
    () => rowsWithWeight(rows, totals.totalAum),
    [rows, totals.totalAum],
  );

  const bookPartitioned = useMemo(
    () => partitionFleetRows(displayRows),
    [displayRows],
  );
  const statementReport = useMemo(() => {
    let marketValue = 0;
    let unrealizedPnl = 0;
    let costBasis = 0;
    for (const sleeve of statements) {
      if (!sleeve.includeInTotal || sleeve.valueBase == null) continue;
      marketValue += sleeve.valueBase;
      if (sleeve.costBasisBase != null && sleeve.costBasisBase > 0) {
        costBasis += sleeve.costBasisBase;
        unrealizedPnl += sleeve.valueBase - sleeve.costBasisBase;
      }
    }
    return { marketValue, unrealizedPnl, costBasis };
  }, [statements]);
  const reloadStatements = useCallback(async () => {
    const listed = await listStatementSleevesClient();
    if (listed.ok) setStatements(listed.data.sleeves);
    await refreshFleetData();
  }, [refreshFleetData]);
  const statementBookLines = useMemo(
    () =>
      buildStatementLines({
        funds: bookPartitioned.statement,
        sleeves: statements,
      }),
    [bookPartitioned.statement, statements],
  );
  /** Same inputs as the sleeve tabs, so the hero bar and tab shares agree. */
  const allocation = useMemo(
    () =>
      fleetAllocationSegments(
        {
          equities: sumFleetMarketValue(bookPartitioned.equities),
          cash: sumFleetMarketValue(bookPartitioned.cash),
          btc: sumFleetMarketValue([
            ...bookPartitioned.btc,
            ...bookPartitioned.xbt,
          ]),
          statement: statementBaseTotals(statementBookLines).known,
        },
        totals.totalAum + statementReport.marketValue,
      ),
    [bookPartitioned, statementBookLines, statementReport, totals.totalAum],
  );
  const sleevePresent = useMemo(
    () => ({
      equities: bookPartitioned.equities.length > 0,
      cash: bookPartitioned.cash.length > 0,
      btc: bookPartitioned.btc.length > 0 || bookPartitioned.xbt.length > 0,
      xbt: false,
      statement: statementBookLines.length > 0,
    }),
    [bookPartitioned, statementBookLines.length],
  );
  const shownView: FleetViewMode =
    viewMode === "all"
      ? "all"
      : sleevePresent[viewMode] || viewMode === "statement"
        ? viewMode
        : resolveFleetSleeveTab(viewMode, sleevePresent);

  const validAccountIds = useMemo(
    () => new Set(accounts.map((account) => account.id)),
    [accounts],
  );

  const accountFilters = useMemo(
    () =>
      parseLogbookAccountIdsFromParams(
        {
          accounts: searchParams.get("accounts"),
          accountId: searchParams.get("accountId"),
        },
        validAccountIds,
      ),
    [searchParams, validAccountIds],
  );

  const scopeFilteredRows = useMemo(
    () =>
      filterFleetRows(displayRows, {
        accountIds: accountFilters.length > 0 ? accountFilters : undefined,
        search: appliedSearch,
      }),
    [displayRows, accountFilters, appliedSearch],
  );

  const scopePartitioned = useMemo(
    () => partitionFleetRows(scopeFilteredRows),
    [scopeFilteredRows],
  );

  const needsFeedCount = useMemo(
    () => countFleetRowsNeedingFeed(scopePartitioned.equities),
    [scopePartitioned],
  );

  const applyNeedsFeedFilter = shouldRetainNeedsFeedFilter(
    needsFeedFilter,
    needsFeedCount,
  );

  const preciousMetalCount = useMemo(
    () => countFleetPreciousMetalRows(scopePartitioned.equities),
    [scopePartitioned],
  );

  const applyPreciousMetalFilter = shouldRetainPreciousMetalFilter(
    preciousMetalFilter,
    preciousMetalCount,
  );

  // Asset class lives on the Investments tab only. Elsewhere it never filters,
  // so no hidden choice narrows All.
  const appliedAssetClass: FleetAssetClassFilter =
    shownView === "equities" ? assetClassFilter : "all";

  const partitioned = useMemo(() => {
    const equities = filterFleetRows(scopePartitioned.equities, {
      assetClass: appliedAssetClass,
      needsFeedOnly: applyNeedsFeedFilter,
      preciousMetalOnly: applyPreciousMetalFilter,
    });
    return { ...scopePartitioned, equities };
  }, [
    scopePartitioned,
    appliedAssetClass,
    applyNeedsFeedFilter,
    applyPreciousMetalFilter,
  ]);
  const statementLines = useMemo(
    () =>
      filterStatementLines(statementBookLines, {
        accountIds: accountFilters,
        search: appliedSearch,
      }),
    [accountFilters, appliedSearch, statementBookLines],
  );

  const driftCount = useMemo(() => countFleetReconcileDrift(rows), [rows]);

  const syncFleetSearchParams = useCallback(
    (mutate: (params: URLSearchParams) => void) => {
      const params = new URLSearchParams(searchParams.toString());
      mutate(params);
      const next = params.toString();
      router.replace(next ? `/fleet?${next}` : "/fleet", { scroll: false });
    },
    [router, searchParams],
  );

  const syncAccountFilters = useCallback(
    (accountIds: string[]) => {
      syncFleetSearchParams((params) => {
        params.delete("accountId");
        const accountsParam = encodeCommaSeparated(accountIds);
        if (accountsParam) params.set("accounts", accountsParam);
        else params.delete("accounts");
      });
    },
    [syncFleetSearchParams],
  );

  const initialAccountFiltersHydrated = useRef(false);

  useEffect(() => {
    if (initialAccountFiltersHydrated.current) return;
    initialAccountFiltersHydrated.current = true;

    if (initialAccountIds.length === 0) return;
    if (
      hasLogbookAccountsInUrl({
        accounts: searchParams.get("accounts"),
        accountId: searchParams.get("accountId"),
      })
    ) {
      return;
    }

    const accountIds = initialAccountIds.filter((id) =>
      validAccountIds.has(id),
    );
    if (accountIds.length > 0) syncAccountFilters(accountIds);
  }, [initialAccountIds, searchParams, syncAccountFilters, validAccountIds]);

  const syncViewMode = useCallback(
    (mode: FleetViewMode) => {
      const sleeve: FleetViewMode = mode === "xbt" ? "btc" : mode;
      setViewMode(sleeve);
      // Saved before the URL replace so the next bare /fleet open matches.
      writeFleetSleeveViewPreference(sleeve);
      const equitiesVisible = sleeve === "all" || sleeve === "equities";
      // Equity-only filters must not linger invisibly on cash/BTC sections.
      if (!equitiesVisible) {
        setAssetClassFilter("all");
        setNeedsFeedFilter(false);
        setPreciousMetalFilter(false);
      }
      syncFleetSearchParams((params) => {
        params.set("view", sleeve);
        if (!equitiesVisible) {
          params.delete("needsFeed");
          params.delete("metal");
        }
      });
    },
    [syncFleetSearchParams],
  );

  const sleeveBookRows = useMemo(() => {
    if (shownView === "equities") return bookPartitioned.equities;
    if (shownView === "cash") return bookPartitioned.cash;
    if (shownView === "btc" || shownView === "xbt") {
      return [...bookPartitioned.btc, ...bookPartitioned.xbt];
    }
    return [
      ...bookPartitioned.equities,
      ...bookPartitioned.cash,
      ...bookPartitioned.btc,
      ...bookPartitioned.xbt,
    ];
  }, [bookPartitioned, shownView]);

  const positionAccountIds = useMemo(() => {
    if (shownView === "statement") {
      return statementBookLines.map((line) => line.accountId);
    }
    const ids = sleeveBookRows.map((row) => row.accountId);
    if (shownView === "all") {
      ids.push(...statementBookLines.map((line) => line.accountId));
    }
    return ids;
  }, [shownView, sleeveBookRows, statementBookLines]);

  const accountCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const accountId of positionAccountIds) {
      map.set(accountId, (map.get(accountId) ?? 0) + 1);
    }
    return map;
  }, [positionAccountIds]);

  const showEquitiesTableOptions =
    shownView === "all" || shownView === "equities";

  const showEquitiesFilters = showEquitiesTableOptions;

  const visibleRowCount = useMemo(() => {
    if (shownView === "equities") return partitioned.equities.length;
    if (shownView === "cash") return partitioned.cash.length;
    if (shownView === "btc" || shownView === "xbt") {
      return partitioned.btc.length + partitioned.xbt.length;
    }
    if (shownView === "statement") return statementLines.length;
    return (
      partitioned.equities.length +
      partitioned.cash.length +
      partitioned.btc.length +
      partitioned.xbt.length +
      statementLines.length
    );
  }, [partitioned, shownView, statementLines.length]);

  const visibleTotalCount = useMemo(() => {
    if (shownView === "equities") return scopePartitioned.equities.length;
    if (shownView === "cash") return scopePartitioned.cash.length;
    if (shownView === "btc" || shownView === "xbt") {
      return scopePartitioned.btc.length + scopePartitioned.xbt.length;
    }
    if (shownView === "statement") return statementBookLines.length;
    return (
      scopePartitioned.equities.length +
      scopePartitioned.cash.length +
      scopePartitioned.btc.length +
      scopePartitioned.xbt.length +
      statementBookLines.length
    );
  }, [scopePartitioned, shownView, statementBookLines.length]);

  const filterSummary = useMemo((): FleetFilterSummary => {
    const accountLabel =
      accountFilters.length > 0
        ? fleetCopy.formatAccountSelectionLabel(
            accountFilters
              .map((id) => accounts.find((account) => account.id === id)?.name)
              .filter((name): name is string => Boolean(name)),
          )
        : undefined;

    return {
      filteredCount: visibleRowCount,
      totalCount: visibleTotalCount,
      accountLabel,
      assetClassLabel:
        showEquitiesFilters && appliedAssetClass !== "all"
          ? fleetCopy.assetClassFilterLabel(appliedAssetClass)
          : undefined,
      query: appliedSearch.trim() || undefined,
      needsFeedOnly:
        showEquitiesFilters && applyNeedsFeedFilter ? true : undefined,
      needsFeedLabel:
        showEquitiesFilters && applyNeedsFeedFilter
          ? fleetCopy.reconcile.needsFeed
          : undefined,
      preciousMetalOnly:
        showEquitiesFilters && applyPreciousMetalFilter ? true : undefined,
      preciousMetalLabel:
        showEquitiesFilters && applyPreciousMetalFilter
          ? fleetCopy.preciousMetal.filter
          : undefined,
    };
  }, [
    visibleRowCount,
    visibleTotalCount,
    accountFilters,
    accounts,
    appliedAssetClass,
    applyNeedsFeedFilter,
    applyPreciousMetalFilter,
    appliedSearch,
    showEquitiesFilters,
    fleetCopy,
  ]);

  const hasActiveFilters =
    accountFilters.length > 0 ||
    search.trim().length > 0 ||
    (showEquitiesFilters && appliedAssetClass !== "all") ||
    (showEquitiesFilters && applyNeedsFeedFilter) ||
    (showEquitiesFilters && applyPreciousMetalFilter);

  const clearScopeFilters = useCallback(() => {
    setAssetClassFilter("all");
    setNeedsFeedFilter(false);
    setPreciousMetalFilter(false);
    syncFleetSearchParams((params) => {
      params.delete("accountId");
      params.delete("accounts");
      params.delete("needsFeed");
      params.delete("metal");
    });
  }, [syncFleetSearchParams]);

  const syncNeedsFeedFilter = useCallback(
    (next: boolean) => {
      setNeedsFeedFilter(next);
      syncFleetSearchParams((params) => {
        if (next) params.set("needsFeed", "1");
        else params.delete("needsFeed");
      });
    },
    [syncFleetSearchParams],
  );

  const syncPreciousMetalFilter = useCallback(
    (next: boolean) => {
      setPreciousMetalFilter(next);
      syncFleetSearchParams((params) => {
        if (next) params.set("metal", "1");
        else params.delete("metal");
      });
    },
    [syncFleetSearchParams],
  );

  // Drop a stale equity filter once its book is empty. One replace so the
  // two deletes cannot overwrite each other.
  useEffect(() => {
    const dropFeed =
      !applyNeedsFeedFilter && parseFleetNeedsFeedFromParams(searchParams);
    const dropMetal =
      !applyPreciousMetalFilter &&
      parseFleetPreciousMetalFromParams(searchParams);
    if (!dropFeed && !dropMetal) return;
    syncFleetSearchParams((params) => {
      if (dropFeed) params.delete("needsFeed");
      if (dropMetal) params.delete("metal");
    });
  }, [
    applyNeedsFeedFilter,
    applyPreciousMetalFilter,
    searchParams,
    syncFleetSearchParams,
  ]);

  const clearAllFilters = useCallback(() => {
    setSearch("");
    setAssetClassFilter("all");
    setNeedsFeedFilter(false);
    setPreciousMetalFilter(false);
    setViewMode("all");
    writeFleetSleeveViewPreference("all");
    syncFleetSearchParams((params) => {
      clearFleetScopeUrlParams(params);
      params.delete("needsFeed");
      params.delete("metal");
      params.set("view", "all");
    });
  }, [syncFleetSearchParams]);

  const pdfLabels = useMemo(
    () => buildFleetReportPdfLabels(fleetCopy),
    [fleetCopy],
  );

  const exportEquitiesCsv = useCallback(() => {
    if (partitioned.equities.length === 0) {
      toast.error(fleetCopy.toast.nothingToExport);
      return;
    }
    const csv = fleetRowsToCsv(partitioned.equities);
    downloadCsv(
      `fleet-holdings-${new Date().toISOString().slice(0, 10)}.csv`,
      csv,
    );
    toast.success(fleetCopy.toast.exported, {
      description: fleetCopy.toast.exportedDescription(
        partitioned.equities.length,
      ),
    });
  }, [fleetCopy, partitioned.equities]);

  const exportEquitiesPdf = useCallback(async () => {
    if (partitioned.equities.length === 0) {
      toast.error(fleetCopy.toast.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportFleetReportPdf } = await loadFleetReportPdf();
        const result = await exportFleetReportPdf({
          rows: partitioned.equities,
          totalAum: totals.totalAum,
          locale,
          baseCurrency,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: fleetCopy.toast.nothingToExport,
          pdfDownloaded: fleetCopy.toast.pdfDownloaded,
          pdfFailed: fleetCopy.toast.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(fleetCopy.toast.pdfFailed);
      }
    });
  }, [
    baseCurrency,
    fleetCopy.toast,
    locale,
    partitioned.equities,
    pdfLabels,
    totals.totalAum,
  ]);

  function openLogbookCreate(accountIds?: string[]) {
    const params = new URLSearchParams();
    params.set("create", "1");
    const accountsParam = encodeCommaSeparated(accountIds ?? []);
    if (accountsParam) params.set("accounts", accountsParam);
    router.push(`/log?${params.toString()}`);
  }

  const handleFeedSaved = useCallback(
    (instrument: UserInstrumentRow, mark?: SavedInstrumentMark | null) => {
      savedInstrumentsRef.current = mergeUserInstrumentLists(
        savedInstrumentsRef.current,
        [instrument],
      );
      setRows((prev) =>
        applySavedInstrumentToFleetRows(prev, instrument, mark),
      );
      void refreshFleetData();
    },
    [refreshFleetData],
  );

  useEffect(() => {
    const nextMode = parseFleetViewMode(searchParams, highlightSymbol);
    startTransition(() => {
      setViewMode(nextMode);
      if (
        nextMode === "cash" ||
        nextMode === "btc" ||
        nextMode === "xbt" ||
        nextMode === "statement"
      ) {
        setAssetClassFilter("all");
        setNeedsFeedFilter(false);
        setPreciousMetalFilter(false);
      }
    });
  }, [searchParams, highlightSymbol]);

  useEffect(() => {
    const mode = parseFleetViewMode(searchParams, highlightSymbol);
    if (
      mode === "cash" ||
      mode === "btc" ||
      mode === "xbt" ||
      mode === "statement"
    ) {
      return;
    }
    startTransition(() =>
      setNeedsFeedFilter(parseFleetNeedsFeedFromParams(searchParams)),
    );
  }, [searchParams, highlightSymbol]);

  // Reconcile SSR/refresh props into local optimistic state (adjust during render).
  const [prevInitialRows, setPrevInitialRows] = useState(initialRows);
  if (initialRows !== prevInitialRows) {
    setPrevInitialRows(initialRows);
    setRows((prev) => mergeFleetRowsById(initialRows, prev));
  }
  const [prevInitialAccounts, setPrevInitialAccounts] =
    useState(initialAccounts);
  if (initialAccounts !== prevInitialAccounts) {
    setPrevInitialAccounts(initialAccounts);
    setAccounts(initialAccounts);
  }
  const [prevInitialStatements, setPrevInitialStatements] =
    useState(initialStatements);
  if (initialStatements !== prevInitialStatements) {
    setPrevInitialStatements(initialStatements);
    setStatements(initialStatements);
  }

  // Uncached holdings API — heals SWR/SSR lag after logbook sells/imports so
  // closed positions disappear without waiting for the 30s fleet-page cache.
  // The page is redrawn only when the positions differ from what the server
  // sent: a redraw reads the same cache and cost ~1.2 MB and ~2.7 s per open.
  useEffect(() => {
    void refreshFleetData({ onlyIfChanged: true });
  }, [refreshFleetData]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey) return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest("input, textarea, select, [contenteditable='true']")
      ) {
        return;
      }

      const index = Number(event.key) - 1;
      const option = fleetCopy.viewModes[index];
      if (!option) return;
      event.preventDefault();
      syncViewMode(option.value);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [fleetCopy.viewModes, syncViewMode]);

  const applyFleetRowUpdate = useCallback(
    (holding: FleetRow) => {
      setRows((prev) => {
        const withRow = prev.map((row) =>
          row.id === holding.id ? holding : row,
        );
        return applyHoldingNicknameToFleetRows(
          withRow,
          holding.symbol,
          holding.name,
        );
      });
      void refreshFleetData();
    },
    [refreshFleetData],
  );

  const applyFleetRowDelete = useCallback(
    (holdingId: string) => {
      setRows((prev) => prev.filter((row) => row.id !== holdingId));
      void refreshFleetData();
    },
    [refreshFleetData],
  );

  usePositionMetadataEvents({
    onUpdated: applyFleetRowUpdate,
    onDeleted: applyFleetRowDelete,
    onFeedSaved: handleFeedSaved,
  });

  const hasBook = rows.length > 0 || statements.length > 0;
  const openStatement = () => {
    const onlyId = accountFilters.length === 1 ? accountFilters[0] : undefined;
    const depot = onlyId
      ? accounts.find(
          (account) => account.id === onlyId && isStatementBookDepot(account),
        )
      : undefined;
    const depotIsEmpty =
      depot != null &&
      statementBookLines.every((line) => line.accountId !== depot.id);
    setStatementTarget({
      mode: "create",
      accountId: depot?.id,
      defaultName: depotIsEmpty ? depot.name : undefined,
    });
  };
  const statementIntentHandled = useRef(false);

  useEffect(() => {
    if (searchParams.get("statement") !== "1") return;
    if (statementIntentHandled.current) return;
    statementIntentHandled.current = true;
    const accountId = searchParams.get("accountId")?.trim() ?? "";
    const locked = accounts.some(
      (account) => account.id === accountId && isStatementBookDepot(account),
    );
    const depot = locked
      ? accounts.find((account) => account.id === accountId)
      : undefined;
    const depotIsEmpty =
      depot != null &&
      statementBookLines.every((line) => line.accountId !== depot.id);
    setStatementTarget({
      mode: "create",
      ...(depot ? { accountId: depot.id } : {}),
      defaultName: depotIsEmpty ? depot.name : undefined,
    });
    setViewMode("statement");
    const params = new URLSearchParams(searchParams.toString());
    params.delete("statement");
    if (!params.get("view")) params.set("view", "statement");
    const next = params.toString();
    router.replace(next ? `/fleet?${next}` : "/fleet", { scroll: false });
  }, [accounts, router, searchParams, statementBookLines]);

  const showLogoCredit = rows.some((row) =>
    holdingLogoIsRemote(resolveHoldingLogo(row)),
  );

  return (
    <>
      {!hasBook ? (
        <FleetEmptyState
          onAddPosition={() => openLogbookCreate()}
          onOpenStatement={openStatement}
          hasPortfolioAccount={resolveHasPortfolioAccount(accounts)}
        />
      ) : (
        <div className="fleet-page-calm fleet-stagger flex flex-col gap-6">
          <FleetAnswerHero
            partitioned={bookPartitioned}
            baseCurrency={baseCurrency}
            report={statementReport}
            reportSleeves={statements}
            allocation={allocation}
          />
          {bookPartitioned.equities.length +
            bookPartitioned.cash.length +
            bookPartitioned.btc.length +
            bookPartitioned.xbt.length +
            statementBookLines.length >
          0 ? (
            <FleetSegmentedView
              viewMode={shownView}
              partitioned={partitioned}
              book={bookPartitioned}
              bookCounts={{
                equities: bookPartitioned.equities.length,
                cash: bookPartitioned.cash.length,
                btc: bookPartitioned.btc.length,
                xbt: bookPartitioned.xbt.length,
                statement: statementBookLines.length,
              }}
              statementLines={statementLines}
              statementBookLines={statementBookLines}
              onEditStatementLine={(line, initialTab, initialReportMode) =>
                setStatementTarget({
                  mode: "line",
                  line,
                  initialTab,
                  initialReportMode,
                })
              }
              onAddStatementLine={openStatement}
              toolbar={
                <FleetPageToolbar
                  search={search}
                  onSearchChange={setSearch}
                  searchComposition={fleetSearch.compositionProps}
                  accounts={accounts}
                  accountFilters={accountFilters}
                  onAccountFiltersChange={syncAccountFilters}
                  accountCounts={accountCounts}
                  totalPositionCount={positionAccountIds.length}
                  assetClassFilter={appliedAssetClass}
                  onAssetClassFilterChange={setAssetClassFilter}
                  needsFeedFilter={applyNeedsFeedFilter}
                  onNeedsFeedFilterChange={syncNeedsFeedFilter}
                  needsFeedCount={needsFeedCount}
                  preciousMetalFilter={applyPreciousMetalFilter}
                  onPreciousMetalFilterChange={syncPreciousMetalFilter}
                  preciousMetalCount={preciousMetalCount}
                  showEquitiesFilters={showEquitiesFilters}
                  showColumnPreset={showEquitiesTableOptions}
                  showAssetClassFilter={shownView === "equities"}
                  onExportCsv={
                    showEquitiesTableOptions ? exportEquitiesCsv : undefined
                  }
                  onExportPdf={
                    showEquitiesTableOptions
                      ? () => {
                          void exportEquitiesPdf();
                        }
                      : undefined
                  }
                  onLogTradeManually={() =>
                    openLogbookCreate(
                      accountFilters.length > 0 ? accountFilters : undefined,
                    )
                  }
                  onOpenStatement={openStatement}
                  exportingPdf={exportingPdf}
                  filterSummary={filterSummary}
                  onClearScopeFilters={clearScopeFilters}
                />
              }
              onViewModeChange={syncViewMode}
              accounts={accounts}
              baseCurrency={baseCurrency}
              fxAsOf={fxAsOf}
              fxStale={fxStale}
              highlightSymbol={highlightSymbol}
              accountFilters={accountFilters}
              hasActiveFilters={hasActiveFilters}
              onClearFilters={clearAllFilters}
              onAddPosition={() =>
                openLogbookCreate(
                  accountFilters.length > 0 ? accountFilters : undefined,
                )
              }
              onConfigureFeed={openConfigureFeed}
              onFleetRebuilt={() => void refreshFleetData()}
              totalAum={totals.totalAum + statementReport.marketValue}
            />
          ) : null}
          <HoldingLogoCredit show={showLogoCredit} />
          {driftCount > 0 ? (
            <FleetStatusStrip
              totalAum={totals.totalAum}
              unrealizedPnl={totals.unrealizedPnl}
              costBasis={totals.costBasis}
              positionCount={totals.count}
              driftCount={driftCount}
              baseCurrency={baseCurrency}
              showBookLine={false}
            />
          ) : null}
        </div>
      )}
      {statementTarget ? (
        <StatementSheet
          key={
            statementTarget.mode === "line"
              ? `${statementTarget.line.id}:${statementTarget.initialTab ?? "reports"}:${statementTarget.initialReportMode ?? "browse"}`
              : `create:${statementTarget.accountId ?? ""}`
          }
          open
          target={statementTarget}
          accounts={accounts}
          baseCurrency={baseCurrency}
          onOpenChange={(next) => {
            if (!next) setStatementTarget(null);
          }}
          onSaved={() => {
            void reloadStatements();
            if (shownView !== "all" && shownView !== "statement") {
              syncViewMode("statement");
            }
          }}
        />
      ) : null}
    </>
  );
}
