"use client";

import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BankAisActualsWhisper } from "@/components/captain/bank-ais/bank-ais-actuals-whisper";
import { BudgetActualsCategoryPanel } from "@/components/captain/budget/budget-actuals-category-panel";
import { BudgetActualsEmptyInbox } from "@/components/captain/budget/budget-actuals-empty-inbox";
import { BudgetActualsOnboardingTip } from "@/components/captain/budget/budget-actuals-onboarding-tip";
import type { BudgetSpendProps } from "@/components/captain/budget/budget-deep-dive-props";
import { BudgetFiltersPanel } from "@/components/captain/budget/budget-filters-panel";
import { BudgetOrphansSheet } from "@/components/captain/budget/budget-orphans-sheet";
import { BudgetReceiptSheet } from "@/components/captain/budget/budget-receipt-sheet";
import { BudgetReconcileSheet } from "@/components/captain/budget/budget-reconcile-sheet";
import { BudgetReconcileStatusBadge } from "@/components/captain/budget/budget-reconcile-status-badge";
import { BudgetSpendAccountChip } from "@/components/captain/budget/budget-spend-account-chip";
import {
  BudgetSpendAnswerHero,
  BudgetSpendHeroSummary,
} from "@/components/captain/budget/budget-spend-answer-hero";
import { BudgetSpendHints } from "@/components/captain/budget/budget-spend-hints";
import { BudgetSpendMonthStrip } from "@/components/captain/budget/budget-spend-month-strip";
import {
  BudgetSpendPeriodDock,
  type BudgetSpendPeriodDockChip,
} from "@/components/captain/budget/budget-spend-period-dock";
import { BudgetSpendToolbarActions } from "@/components/captain/budget/budget-spend-toolbar-actions";
import { BudgetStatementCheckBadge } from "@/components/captain/budget/budget-statement-check-badge";
import { BudgetTransactionInbox } from "@/components/captain/budget/budget-transaction-inbox";
import { BudgetTransactionMiniSheet } from "@/components/captain/budget/budget-transaction-mini-sheet";
import { BudgetWelcomeHero } from "@/components/captain/budget/budget-welcome-hero";
import { SavingsTransferSuggestion } from "@/components/captain/budget/savings-transfer-suggestion";
import { useBudgetSpendUrl } from "@/components/captain/budget/use-budget-spend-url";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetInboxHashFollow } from "@/hooks/use-budget-inbox-hash-follow";
import { useBudgetReconcileStatus } from "@/hooks/use-budget-reconcile-status";
import { useBudgetRefresh } from "@/hooks/use-budget-refresh";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useDeferredBudgetReconcile } from "@/hooks/use-deferred-budget-reconcile";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { cfoPackReferenceAsOf } from "@/lib/captain/ai/cfo-pack-shared";
import { overviewScopeKey } from "@/lib/captain/ai/overview-insights-shared";
import { isActualsPeriodEmpty } from "@/lib/captain/budget/budget-actuals-empty-shared";
import { budgetActualsPdfLabelsFromCopy } from "@/lib/captain/budget/budget-actuals-pdf-labels-shared";
import { loadBudgetActualsReportPdf } from "@/lib/captain/budget/budget-actuals-report-pdf-lazy";
import { hasBudgetActualsPdfSignal } from "@/lib/captain/budget/budget-actuals-report-pdf-shared";
import {
  BUDGET_SPEND_IMPORT_PARAM,
  isBudgetSpendImportOpen,
} from "@/lib/captain/budget/budget-bank-import-shared";

const BudgetTrendChart = dynamic(
  () =>
    import("@/components/captain/budget/budget-trend-chart").then(
      (mod) => mod.BudgetTrendChart,
    ),
  { ssr: false },
);

import {
  adjacentActualsCategories,
  aggregateCategorySummary,
  BUDGET_TRANSACTIONS_INBOX_ID,
  defaultCategorySummarySort,
  filterCategorySummaryRows,
  revealActualsBookings,
} from "@/lib/captain/budget/budget-category-summary-shared";
import {
  buildBudgetCompanionNudgeDrafts,
  filterTransactionsLast90d,
} from "@/lib/captain/budget/budget-companion-nudges-shared";
import { countBudgetInboxAccountTransfers } from "@/lib/captain/budget/budget-inbox-list-shared";
import {
  BUDGET_SPEND_CREATE_QUERY,
  BUDGET_SPEND_MONTH_ALL,
  budgetSpendHref,
  defaultMonthForSpendCreate,
  isBudgetSpendCreateOpen,
  isBudgetSpendMonthAll,
  listBudgetSpendMonthsForYear,
  stripBudgetSpendCreateParam,
} from "@/lib/captain/budget/budget-period-shared";
import { shouldOpenBudgetReconcileSheet } from "@/lib/captain/budget/budget-reconcile-status-shared";
import {
  buildCategoryBreakdown,
  buildMonthlyTrend,
  filterBudgetByYear,
  filterBudgetByYearMonth,
  summarizeMonthCashFlow,
} from "@/lib/captain/budget/budget-shared";
import {
  spendHeroBookingCounts,
  spendHeroPeriodProgress,
  spendHeroTodayIso,
} from "@/lib/captain/budget/budget-spend-hero-shared";
import { selectStatementForPeriod } from "@/lib/captain/budget/budget-statement-shared";
import {
  appendBudgetTransactionPages,
  type BudgetTransactionRow,
} from "@/lib/captain/budget/budget-transactions-shared";
import { BUDGET_PLAIN_GUIDE_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import {
  savingsActualParts,
  savingsPeriodWindow,
} from "@/lib/captain/budget/savings-shared";
import { budgetRowsToCsv, downloadCsv } from "@/lib/captain/core/csv-export";
import {
  formatMonthLong,
  formatMonthYear,
} from "@/lib/captain/core/formatters";
import {
  CAPTAIN_BANK_IMPORT_SAVED_EVENT,
  openBankStatementImport,
} from "@/lib/captain/import/quick-import-shared";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
  serializeHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainActualsSplit } from "@/providers/captain-actuals-split-provider";

export function BudgetSpend({
  initialRows,
  initialTransactions,
  initialTransactionsHasMore = false,
  initialTransactionsCursor = null,
  initialCategoryScoped = null,
  initialStatements = [],
  years,
  accountFilter = null,
  initialAccountCashFlow = null,
  initialTransferBookingCount = 0,
  shell,
  openBankingConfigured = false,
  expense90dFacts = [],
  companionAudit = null,
  savingsAccounts = [],
  accountReconcileHints,
  timeZone = null,
}: BudgetSpendProps) {
  const budgetCopy = useBudgetCopy();
  const { formatLocale } = useFormatBaseMoney();
  const { locale } = useCaptainLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [rows, setRows] = useState(initialRows);
  const [transactions, setTransactions] = useState(initialTransactions);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [txHasMore, setTxHasMore] = useState(initialTransactionsHasMore);
  const categoryBookingCounts = useMemo(
    () =>
      txHasMore
        ? null
        : {
            income: spendHeroBookingCounts(transactions, "income"),
            expense: spendHeroBookingCounts(transactions, "expense"),
          },
    [transactions, txHasMore],
  );
  const [txCursor, setTxCursor] = useState<string | null>(
    initialTransactionsCursor,
  );
  const [accountCashFlow, setAccountCashFlow] = useState(
    initialAccountCashFlow,
  );
  const [serverTransferCount, setServerTransferCount] = useState(
    initialTransferBookingCount,
  );
  const reconcileRequested = searchParams.get("reconcile") === "1";
  const [reconcileDismissed, setReconcileDismissed] = useState(false);
  const [reconcileManualOpen, setReconcileManualOpen] = useState(false);
  const [orphansOpen, setOrphansOpen] = useState(false);
  const receiptRequested = searchParams.get("receipt") === "1";
  const [receiptDismissed, setReceiptDismissed] = useState(false);
  const [receiptManualOpen, setReceiptManualOpen] = useState(false);
  const { actualsSplitEnabled } = useCaptainActualsSplit();
  const receiptOpen =
    actualsSplitEnabled &&
    (receiptManualOpen || (receiptRequested && !receiptDismissed));

  const importDeepLinkHandled = useRef(false);
  const createDeepLinkHandled = useRef(false);
  const [miniCreateOpen, setMiniCreateOpen] = useState(false);
  const {
    year,
    month,
    category: activityCategoryFilter,
    flow: categoryFlowFilter,
    setMonth,
    setPeriod,
    setCategoryFilter,
    setFlowFilter: setCategoryFlowFilter,
    clearCategoryAndFlow,
    clearAccountFilter,
    toggleCategoryFilter,
    toggleTransferCategory,
  } = useBudgetSpendUrl({ rows });
  const scopedAccountId = accountFilter?.id ?? null;

  const personFilter = useMemo(
    () => parseHouseholdPersonFilter(searchParams.get(HOUSEHOLD_PERSON_QUERY)),
    [searchParams],
  );
  const scopeKey = overviewScopeKey(personFilter);
  const personQuery =
    personFilter.kind === "all"
      ? null
      : serializeHouseholdPersonFilter(personFilter);
  const spendAsOf = useMemo(() => {
    if (isBudgetSpendMonthAll(month)) {
      return spendHeroTodayIso(timeZone);
    }
    return cfoPackReferenceAsOf(year, month, new Date(), timeZone);
  }, [month, timeZone, year]);
  const companionDrafts = useMemo(() => {
    if (scopedAccountId) return [];
    return buildBudgetCompanionNudgeDrafts({
      surface: "spend",
      scopeKey,
      asOf: spendAsOf,
      today: new Date(),
      viewYear: year,
      viewMonth: isBudgetSpendMonthAll(month) ? null : month,
      personQuery,
      transactions: filterTransactionsLast90d(transactions, spendAsOf),
      audit: companionAudit,
    });
  }, [
    companionAudit,
    month,
    personQuery,
    scopeKey,
    scopedAccountId,
    spendAsOf,
    transactions,
    year,
  ]);

  const yearAll = isBudgetSpendMonthAll(month);
  // Read each render: a page left open past midnight moves to the new day.
  const todayIso = spendHeroTodayIso(timeZone);
  const periodProgress = useMemo(
    () =>
      spendHeroPeriodProgress(
        year,
        typeof month === "number" ? month : null,
        todayIso,
      ),
    [month, todayIso, year],
  );
  // Discriminant narrowing — do not rely on `yearAll` alone for number props.
  const viewedMonth = typeof month === "number" ? month : null;
  const createMonth =
    viewedMonth ?? defaultMonthForSpendCreate({ year, month });
  const refreshMonth = viewedMonth ?? undefined;
  const chartActiveMonth = viewedMonth ?? undefined;

  const prevCategoryFilter = useRef<string | null>(null);
  useEffect(() => {
    // Category pick → bookings. Side by side on wide screens nothing jumps.
    if (
      activityCategoryFilter &&
      activityCategoryFilter !== prevCategoryFilter.current
    ) {
      revealActualsBookings();
    }
    prevCategoryFilter.current = activityCategoryFilter;
  }, [activityCategoryFilter]);

  useBudgetInboxHashFollow();

  useEffect(() => {
    if (importDeepLinkHandled.current) return;
    if (
      !isBudgetSpendImportOpen(
        searchParams.get(BUDGET_SPEND_IMPORT_PARAM) ?? undefined,
      )
    ) {
      return;
    }
    importDeepLinkHandled.current = true;
    openBankStatementImport();
    const params = new URLSearchParams(searchParams.toString());
    params.delete(BUDGET_SPEND_IMPORT_PARAM);
    const qs = params.toString();
    router.replace(qs ? `/budget/spend?${qs}` : `/budget/spend`, {
      scroll: false,
    });
  }, [router, searchParams]);

  useEffect(() => {
    if (createDeepLinkHandled.current) return;
    if (!isBudgetSpendCreateOpen(searchParams.get(BUDGET_SPEND_CREATE_QUERY))) {
      return;
    }
    createDeepLinkHandled.current = true;
    /* eslint-disable react-hooks/set-state-in-effect -- open sheet from ?create=1 deep link (one-shot; pairs with router.replace) */
    setMiniCreateOpen(true);
    /* eslint-enable react-hooks/set-state-in-effect */
    const params = new URLSearchParams(searchParams.toString());
    stripBudgetSpendCreateParam(params);
    const qs = params.toString();
    router.replace(qs ? `/budget/spend?${qs}` : `/budget/spend`, {
      scroll: false,
    });
  }, [router, searchParams]);

  const openBankImport = useCallback(() => openBankStatementImport(), []);

  const monthTitleLabel = useMemo(() => {
    if (viewedMonth == null) return String(year);
    return formatMonthLong(viewedMonth, formatLocale);
  }, [formatLocale, viewedMonth, year]);
  const [categoryOffPlanOnly, setCategoryOffPlanOnly] = useState(false);
  const reconcileStatus = useBudgetReconcileStatus(
    transactions,
    accountReconcileHints,
  );
  const reconcileOpen = shouldOpenBudgetReconcileSheet({
    manualOpen: reconcileManualOpen,
    requestedByUrl: reconcileRequested,
    dismissed: reconcileDismissed,
    status: reconcileStatus,
  });

  const statementForPeriod = useMemo(
    () => selectStatementForPeriod(initialStatements, year, viewedMonth),
    [initialStatements, year, viewedMonth],
  );

  const yearOptions = useMemo(
    () => years.map((y) => y.year).sort((a, b) => b - a),
    [years],
  );

  const monthsForYear = useMemo(
    () => listBudgetSpendMonthsForYear(rows, year),
    [rows, year],
  );
  const monthsForAnyYear = useCallback(
    (forYear: number) => listBudgetSpendMonthsForYear(rows, forYear),
    [rows],
  );
  const periodFilterRef = useRef<HTMLDivElement>(null);

  const scopeEntries = useMemo(() => {
    if (viewedMonth == null) return filterBudgetByYear(rows, year);
    return filterBudgetByYearMonth(rows, year, viewedMonth);
  }, [rows, year, viewedMonth]);

  const rollupCashFlow = useMemo(
    () => summarizeMonthCashFlow(scopeEntries),
    [scopeEntries],
  );
  const cashFlow =
    scopedAccountId && accountCashFlow
      ? {
          ...rollupCashFlow,
          ...accountCashFlow,
          netVariance: 0,
          expenseSpentPct: null,
        }
      : rollupCashFlow;

  /** Raw breakdown (multi-line plan + rollups) — table aggregates itself. */
  const categories = useMemo(
    () => buildCategoryBreakdown(scopeEntries),
    [scopeEntries],
  );
  const savingsParts = useMemo(() => {
    const window = savingsPeriodWindow(year, viewedMonth);
    return savingsActualParts({
      bookings: transactions.map((row) => ({
        id: row.id,
        date: row.date,
        amount: row.amount,
        flow: row.flow,
        accountId: row.accountId,
        category: row.category,
      })),
      accounts: savingsAccounts,
      from: window.from,
      to: window.to,
    });
  }, [savingsAccounts, transactions, viewedMonth, year]);

  /** Aggregated category count — matches table “Kategorien N” counter. */
  const categoryToolbarCount = useMemo(
    () =>
      filterCategorySummaryRows(aggregateCategorySummary(categories), {
        flowFilter: categoryFlowFilter,
        categoryLabel: budgetCopy.categoryLabel,
        offPlanOnly: categoryOffPlanOnly,
      }).length,
    [
      categories,
      categoryFlowFilter,
      categoryOffPlanOnly,
      budgetCopy.categoryLabel,
    ],
  );

  const offPlanCategories = useMemo(
    () =>
      new Set(
        filterCategorySummaryRows(aggregateCategorySummary(categories), {
          flowFilter: "all",
          categoryLabel: budgetCopy.categoryLabel,
          offPlanOnly: true,
        }).map((row) => row.category),
      ),
    [categories, budgetCopy.categoryLabel],
  );

  const clearActualsViewFilters = useCallback(() => {
    clearCategoryAndFlow();
    setCategoryOffPlanOnly(false);
    if (scopedAccountId) clearAccountFilter();
  }, [clearAccountFilter, clearCategoryAndFlow, scopedAccountId]);

  const transferBookingCount = txHasMore
    ? serverTransferCount
    : countBudgetInboxAccountTransfers(transactions);

  const toggleTransferFilter = useCallback(() => {
    setCategoryOffPlanOnly(false);
    toggleTransferCategory();
  }, [toggleTransferCategory]);

  const categoryBrowse = useMemo(() => {
    if (
      !activityCategoryFilter ||
      (categoryFlowFilter !== "income" && categoryFlowFilter !== "expense")
    ) {
      return null;
    }
    const visible = defaultCategorySummarySort(
      filterCategorySummaryRows(aggregateCategorySummary(categories), {
        flowFilter: categoryFlowFilter,
        categoryLabel: budgetCopy.categoryLabel,
        offPlanOnly: categoryOffPlanOnly,
      }),
      budgetCopy.categoryLabel,
      formatLocale,
    );
    const items = visible
      .filter(
        (row) =>
          row.actual > 0 ||
          (row.category === activityCategoryFilter &&
            row.flow === categoryFlowFilter),
      )
      .map((row) => ({ category: row.category, flow: row.flow }));
    const adjacent = adjacentActualsCategories(items, {
      category: activityCategoryFilter,
      flow: categoryFlowFilter,
    });
    const prev = adjacent.prev;
    const next = adjacent.next;
    if (!prev && !next) return null;
    return {
      prevLabel: prev ? budgetCopy.categoryLabel(prev.category) : null,
      nextLabel: next ? budgetCopy.categoryLabel(next.category) : null,
      onPrev: prev
        ? () => toggleCategoryFilter(prev.category, prev.flow)
        : undefined,
      onNext: next
        ? () => toggleCategoryFilter(next.category, next.flow)
        : undefined,
    };
  }, [
    activityCategoryFilter,
    budgetCopy,
    categories,
    categoryFlowFilter,
    categoryOffPlanOnly,
    formatLocale,
    toggleCategoryFilter,
  ]);

  const trend = useMemo(
    () => buildMonthlyTrend(rows, year, formatLocale),
    [formatLocale, rows, year],
  );

  const periodName = yearAll ? String(year) : `${monthTitleLabel} ${year}`;
  const periodScope =
    viewedMonth == null
      ? String(year)
      : formatMonthYear(year, viewedMonth, formatLocale);
  const pinnedPeriodLabel =
    viewedMonth == null
      ? budgetCopy.periodFilters.yearAllLabel(year)
      : periodScope;
  const pinnedChips: BudgetSpendPeriodDockChip[] = [];
  if (activityCategoryFilter) {
    pinnedChips.push({
      label: budgetCopy.categoryLabel(activityCategoryFilter),
      onClear: () => setCategoryFilter(null),
    });
  }
  if (accountFilter) {
    pinnedChips.push({
      label: accountFilter.name,
      onClear: clearAccountFilter,
    });
  }
  /**
   * Period with no bookings — hide KPIs, category chrome, and coaching.
   * Keep the inbox when Year-All still has more pages (empty first batch).
   */
  const showEarlyTxEmpty = isActualsPeriodEmpty({
    transactionCount: transactions.length,
    categoryFilter: activityCategoryFilter,
    accountFilter: scopedAccountId,
    hasMore: txHasMore,
    search: searchParams.get("search"),
    flowFilter: categoryFlowFilter,
    offPlanOnly: categoryOffPlanOnly,
  });

  const refreshBudgetData = useBudgetRefresh({
    scope: "spend",
    year,
    month: refreshMonth,
    accountId: scopedAccountId,
    onEntries: setRows,
    onTransactions: (next, meta) => {
      setTransactions(next);
      setTxHasMore(meta?.hasMore ?? false);
      setTxCursor(meta?.nextCursor ?? null);
      if (meta?.accountCashFlow !== undefined) {
        setAccountCashFlow(meta.accountCashFlow);
      }
      if (meta?.transferBookingCount != null) {
        setServerTransferCount(meta.transferBookingCount);
      }
    },
  });

  useEffect(() => {
    const onSaved = () => {
      void refreshBudgetData();
    };
    window.addEventListener(CAPTAIN_BANK_IMPORT_SAVED_EVENT, onSaved);
    return () => {
      window.removeEventListener(CAPTAIN_BANK_IMPORT_SAVED_EVENT, onSaved);
    };
  }, [refreshBudgetData]);

  function handleYearPageAppend(
    extra: BudgetTransactionRow[],
    meta: { hasMore: boolean; nextCursor: string | null },
  ) {
    setTransactions((prev) => appendBudgetTransactionPages(prev, extra));
    setTxHasMore(meta.hasMore);
    setTxCursor(meta.nextCursor);
  }

  useDeferredBudgetReconcile({
    year,
    month: refreshMonth,
    onReconciled: refreshBudgetData,
  });

  function handleYearChange(nextYear: number) {
    if (viewedMonth == null) {
      setPeriod(nextYear, BUDGET_SPEND_MONTH_ALL);
      return;
    }
    const nextMonths = listBudgetSpendMonthsForYear(rows, nextYear);
    const nextMonth = nextMonths.includes(viewedMonth)
      ? viewedMonth
      : (nextMonths[nextMonths.length - 1] ?? 1);
    setPeriod(nextYear, nextMonth);
  }

  function openCreate() {
    setMiniCreateOpen(true);
  }

  const exportYearRows = useMemo(
    () => rows.filter((r) => r.year === year),
    [rows, year],
  );
  const canExportCsv = exportYearRows.length > 0;

  const pdfPeriod = useMemo(
    () => ({
      year,
      month: viewedMonth,
    }),
    [viewedMonth, year],
  );

  const canExportPdf = useMemo(
    () => hasBudgetActualsPdfSignal(rows, pdfPeriod),
    [pdfPeriod, rows],
  );

  const actualsPdfLabels = useMemo(
    () => budgetActualsPdfLabelsFromCopy(budgetCopy.actualsPdf, budgetCopy.pdf),
    [budgetCopy.actualsPdf, budgetCopy.pdf],
  );

  const categoryLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const row of rows) {
      if (row.year !== year) continue;
      if (labels[row.category] != null) continue;
      labels[row.category] = budgetCopy.categoryLabel(row.category);
    }
    return labels;
  }, [budgetCopy, rows, year]);

  function handleExport() {
    if (!canExportCsv || scopedAccountId) return;
    downloadCsv(
      `budget-deep-dive-${year}.csv`,
      budgetRowsToCsv(
        exportYearRows.map((row) => ({
          year: row.year,
          month: row.month,
          category: row.category,
          planned: row.planned,
          actual: row.actual,
          variance: row.variance,
        })),
      ),
    );
  }

  const handleExportPdf = useCallback(async () => {
    if (!canExportPdf || scopedAccountId) {
      toast.error(budgetCopy.toast.nothingToExportActuals);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportBudgetActualsReportPdf } =
          await loadBudgetActualsReportPdf();
        const result = await exportBudgetActualsReportPdf({
          rows,
          period: pdfPeriod,
          categoryLabels,
          locale,
          labels: actualsPdfLabels,
          savingsParts,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: budgetCopy.toast.nothingToExportActuals,
          pdfDownloaded: budgetCopy.toast.pdfDownloaded,
          pdfFailed: budgetCopy.toast.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(budgetCopy.toast.pdfFailed);
      }
    });
  }, [
    actualsPdfLabels,
    budgetCopy.toast,
    canExportPdf,
    categoryLabels,
    locale,
    pdfPeriod,
    rows,
    savingsParts,
    scopedAccountId,
  ]);

  const sheet = (
    <BudgetTransactionMiniSheet
      open={miniCreateOpen}
      mode="create"
      year={year}
      month={createMonth}
      defaultAccountId={scopedAccountId}
      onOpenChange={setMiniCreateOpen}
      onSaved={() => {
        setMiniCreateOpen(false);
        void refreshBudgetData();
      }}
    />
  );

  const reconcileSheet = (
    <BudgetReconcileSheet
      open={reconcileOpen}
      onOpenChange={(open) => {
        if (!open) {
          setReconcileManualOpen(false);
          setReconcileDismissed(true);
          if (reconcileRequested) {
            router.replace(
              budgetSpendHref(
                year,
                month,
                null,
                null,
                searchParams.get(HOUSEHOLD_PERSON_QUERY),
                scopedAccountId,
              ),
            );
          }
        }
      }}
      rows={transactions}
      year={year}
      month={month}
      onReconciled={() => {
        refreshBudgetData();
      }}
    />
  );

  const receiptSheet = (
    <BudgetReceiptSheet
      open={receiptOpen}
      onOpenChange={(open) => {
        setReceiptManualOpen(open);
        if (!open) {
          setReceiptDismissed(true);
          if (receiptRequested) {
            const params = new URLSearchParams(searchParams.toString());
            params.delete("receipt");
            const qs = params.toString();
            router.replace(qs ? `/budget/spend?${qs}` : `/budget/spend`, {
              scroll: false,
            });
          }
        }
      }}
      year={year}
      month={isBudgetSpendMonthAll(month) ? "all" : month}
      rows={transactions}
      person={searchParams.get(HOUSEHOLD_PERSON_QUERY)}
      onApplied={() => {
        refreshBudgetData();
      }}
    />
  );

  const orphansSheet = (
    <BudgetOrphansSheet
      open={orphansOpen}
      onOpenChange={setOrphansOpen}
      rows={transactions}
      onDeleted={() => {
        refreshBudgetData();
      }}
      onAssigned={() => {
        refreshBudgetData();
      }}
    />
  );

  // Single ⋯ menu instance (empty + populated). Avoids Playwright strict-mode
  // flakes when empty↔data transitions leave two triggers in the tree briefly.
  const pageActions = (
    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
      <BudgetReconcileStatusBadge
        status={reconcileStatus}
        onReview={() => setReconcileManualOpen(true)}
      />
      <BudgetSpendToolbarActions
        onExport={handleExport}
        onExportPdf={() => void handleExportPdf()}
        onManualEntry={openCreate}
        onImportBankStatement={openBankImport}
        onReviewDuplicates={() => setReconcileManualOpen(true)}
        onMatchReceipt={
          actualsSplitEnabled ? () => setReceiptManualOpen(true) : undefined
        }
        onReviewOrphans={() => setOrphansOpen(true)}
        exportEnabled={canExportCsv && !scopedAccountId}
        exportPdfEnabled={canExportPdf && !scopedAccountId}
        exportingPdf={exportingPdf}
        onBankAisSynced={refreshBudgetData}
        openBankingConfigured={openBankingConfigured}
      />
    </div>
  );

  const aisMeta = (
    <BankAisActualsWhisper density="chip" onSynced={refreshBudgetData} />
  );

  return (
    <CaptainPageShell
      eyebrow={shell.eyebrow}
      title={shell.title}
      titleCompact={shell.titleCompact}
      titleBadge={<HouseholdPersonFilterChip />}
      scope={periodScope}
      wide
      compact
      actions={pageActions}
      meta={aisMeta}
    >
      <div className="budget-spend household-page-calm fleet-stagger">
        {showEarlyTxEmpty || scopedAccountId ? null : (
          <BudgetWelcomeHero monthLabel={periodName} />
        )}

        {showEarlyTxEmpty || scopedAccountId ? null : (
          <BudgetSpendHints
            drafts={companionDrafts}
            expense90dFacts={expense90dFacts}
          />
        )}

        <div ref={periodFilterRef} className="flex min-w-0 flex-col gap-2.5">
          {accountFilter ? (
            <BudgetSpendAccountChip
              name={accountFilter.name}
              onClear={clearAccountFilter}
            />
          ) : null}
          <div className="budget-toolbar-row flex min-w-0 flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
            <BudgetFiltersPanel
              year={year}
              month={month}
              years={yearOptions}
              monthsForYear={monthsForYear}
              onYearChange={handleYearChange}
              onMonthChange={setMonth}
            />
            {showEarlyTxEmpty ? null : (
              <BudgetStatementCheckBadge
                statement={statementForPeriod}
                hideUnknown
                onlyGap
                className="w-full sm:w-auto sm:max-w-md"
              />
            )}
          </div>
        </div>

        <BudgetSpendPeriodDock
          watchRef={periodFilterRef}
          year={year}
          month={month}
          years={yearOptions}
          monthsForYear={monthsForAnyYear}
          periodLabel={pinnedPeriodLabel}
          onPeriodChange={setPeriod}
          chips={pinnedChips}
          showCategoriesJump={!scopedAccountId && !showEarlyTxEmpty}
          summary={
            showEarlyTxEmpty ? null : (
              <BudgetSpendHeroSummary
                cashFlow={cashFlow}
                periodProgress={periodProgress}
              />
            )
          }
          summaryHeroTestId="spend-answer-hero"
        />

        {showEarlyTxEmpty ? null : (
          <>
            <BudgetSpendAnswerHero
              cashFlow={cashFlow}
              bookingCount={txHasMore ? null : transactions.length}
              periodProgress={periodProgress}
              footer={
                scopedAccountId ? null : (
                  <BudgetSpendMonthStrip
                    series={trend}
                    monthsWithData={monthsForYear}
                    activeMonth={viewedMonth}
                    onSelectMonth={(next) => setPeriod(year, next)}
                  />
                )
              }
            />

            {scopedAccountId ? null : (
              <BudgetTrendChart
                series={trend}
                year={year}
                activeMonth={chartActiveMonth}
                hideWhenFolded
              />
            )}

            {scopedAccountId ? null : (
              <BudgetActualsOnboardingTip
                year={year}
                month={createMonth}
                bookingCount={transactions.length}
              />
            )}
          </>
        )}

        {showEarlyTxEmpty ? (
          <div id={BUDGET_TRANSACTIONS_INBOX_ID} className="scroll-mt-24">
            <BudgetActualsEmptyInbox
              onImport={openBankImport}
              onManualEntry={openCreate}
              openBankingConfigured={openBankingConfigured}
            />
          </div>
        ) : (
          <div
            className={cn(
              "budget-spend-split",
              scopedAccountId && "budget-spend-split--single",
            )}
          >
            {scopedAccountId ? null : (
              <div className="budget-spend-split__categories">
                <BudgetActualsCategoryPanel
                  year={year}
                  yearAll={yearAll}
                  periodName={periodName}
                  monthShortLabel={monthTitleLabel}
                  categories={categories}
                  categoryFlowFilter={categoryFlowFilter}
                  offPlanOnly={categoryOffPlanOnly}
                  activityCategoryFilter={activityCategoryFilter}
                  categoryToolbarCount={categoryToolbarCount}
                  onFlowFilterChange={setCategoryFlowFilter}
                  onOffPlanOnlyChange={setCategoryOffPlanOnly}
                  onSelectCategory={toggleCategoryFilter}
                  onClearCategory={() => setCategoryFilter(null)}
                  transferBookingCount={transferBookingCount}
                  onToggleTransfer={toggleTransferFilter}
                  savingsParts={savingsParts}
                  bookingCounts={categoryBookingCounts}
                />
              </div>
            )}
            <div
              id={BUDGET_TRANSACTIONS_INBOX_ID}
              className="budget-spend-split__bookings scroll-mt-24 space-y-3"
            >
              <SavingsTransferSuggestion onChanged={refreshBudgetData} />
              <BudgetTransactionInbox
                initialRows={transactions}
                initialHasMore={txHasMore}
                initialCursor={txCursor}
                initialCategoryScoped={initialCategoryScoped}
                year={year}
                month={month}
                categoryFilter={activityCategoryFilter}
                accountId={scopedAccountId}
                flowFilter={categoryFlowFilter}
                offPlanOnly={categoryOffPlanOnly}
                offPlanCategories={offPlanCategories}
                budgetEntries={scopeEntries}
                onEntriesChanged={refreshBudgetData}
                onYearPageAppend={handleYearPageAppend}
                categoryBrowse={categoryBrowse}
                onClearCategoryFilter={
                  activityCategoryFilter ||
                  categoryFlowFilter !== "all" ||
                  categoryOffPlanOnly ||
                  scopedAccountId
                    ? clearActualsViewFilters
                    : undefined
                }
                openBankingConfigured={openBankingConfigured}
              />
            </div>
          </div>
        )}

        {reconcileSheet}
        {receiptSheet}
        {orphansSheet}

        {sheet}

        {showEarlyTxEmpty ? null : (
          <div className="mt-1 border-t border-border/20 pt-3">
            <CaptainHelpTopicLink
              href={BUDGET_PLAIN_GUIDE_HELP_HREF}
              label={budgetCopy.plainGuide.title}
              ariaLabel={budgetCopy.plainGuide.helpAria}
            />
          </div>
        )}
      </div>
    </CaptainPageShell>
  );
}
