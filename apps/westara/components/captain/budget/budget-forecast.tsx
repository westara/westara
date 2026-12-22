"use client";

import { HelpCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { BudgetClearYearDialog } from "@/components/captain/budget/budget-clear-year-dialog";
import { BudgetDraftFromActualsSheet } from "@/components/captain/budget/budget-draft-from-actuals-sheet";
import { BudgetEntryFormSheet } from "@/components/captain/budget/budget-entry-form-sheet";
import { BudgetForecastCompanionNotices } from "@/components/captain/budget/budget-forecast-companion-notices";
import { BudgetForecastPageActions } from "@/components/captain/budget/budget-forecast-page-actions";
import { BudgetForecastSparkline } from "@/components/captain/budget/budget-forecast-sparkline";
import { BudgetReclassifySheet } from "@/components/captain/budget/budget-reclassify-sheet";
import { BudgetYearForecastTable } from "@/components/captain/budget/budget-year-forecast-table";
import { SavingsGoalsBudgetLink } from "@/components/captain/budget/savings-goals-budget-link";
import { useBudgetYearUrl } from "@/components/captain/budget/use-budget-year-url";
import { CaptainAnswerHero } from "@/components/captain/captain-answer-hero";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Illustration } from "@/components/captain/illustration";
import { useIntroSceneCopy } from "@/components/captain/intro-scene/intro-scene";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetRefresh } from "@/hooks/use-budget-refresh";
import { useCanShareSnapshotPdf } from "@/hooks/use-can-share-snapshot-pdf";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useDeferredBudgetReconcile } from "@/hooks/use-deferred-budget-reconcile";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import {
  budgetDraftYearOptions,
  canOpenBudgetDraftFromActuals,
  countBudgetLoggedMonthsInYear,
  countBudgetPlannedInYear,
} from "@/lib/captain/budget/budget-draft-from-actuals-shared";
import {
  applyReclassifyResultToRows,
  mergeBudgetEntries,
  mergeBudgetEntry,
} from "@/lib/captain/budget/budget-entries-merge-shared";
import {
  type ForecastActiveCell,
  forecastLineMatchesRow,
  resolveForecastCellEntry,
} from "@/lib/captain/budget/budget-forecast-cell-shared";
import { budgetForecastSparkValues } from "@/lib/captain/budget/budget-forecast-sparkline";
import {
  type BudgetForecastView,
  buildForecastVisibleMonths,
  defaultMonthForForecastCreate,
  forecastVisiblePeriodScope,
  resolveForecastAnchorMonth,
  sumMonthTotalsForMonths,
} from "@/lib/captain/budget/budget-forecast-view-shared";
import { budgetPdfShareToastForResult } from "@/lib/captain/budget/budget-pdf-share-toast-shared";
import type { BudgetReportPdfLabels } from "@/lib/captain/budget/budget-report-pdf";
import { loadBudgetReportPdf } from "@/lib/captain/budget/budget-report-pdf-lazy";
import { hasBudgetPlanPdfSignal } from "@/lib/captain/budget/budget-report-pdf-shared";
import {
  type BudgetEntryRow,
  type BudgetYearSummary,
  buildYearForecastTable,
  forecastLineKey,
  forecastTableHasMultiplePeople,
  summarizeBudgetByYear,
  type YearForecastLine,
} from "@/lib/captain/budget/budget-shared";
import { BUDGET_PLAIN_GUIDE_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import { formatMonthShort } from "@/lib/captain/core/formatters";
import { CAPTAIN_EMPTY_BTN_GOLD } from "@/lib/captain/core/ui-classes-shared";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  HOUSEHOLD_PERSON_QUERY,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";

type BudgetForecastProps = {
  initialRows: BudgetEntryRow[];
  years: BudgetYearSummary[];
  defaultYear: number;
  defaultMonth: number;
  shell: {
    eyebrow: string;
    title: string;
    description: string;
  };
  personNames?: Record<string, string>;
};

function forecastActiveCellFromEntry(
  entry: BudgetEntryRow,
  month = entry.month,
): ForecastActiveCell {
  return {
    lineKey: forecastLineKey(
      entry.flow,
      entry.category,
      entry.entryKind,
      entry.recurrence,
      entry.userId,
    ),
    month,
  };
}

function resolveDeepLinkEntry(
  rows: BudgetEntryRow[],
  year: number,
  editEntryId: string | null,
): BudgetEntryRow | null {
  if (!editEntryId) return null;
  const entry = rows.find((row) => row.id === editEntryId) ?? null;
  if (!entry || entry.year !== year) return null;
  return entry;
}

export function BudgetForecast({
  initialRows,
  years,
  defaultYear,
  defaultMonth,
  shell,
  personNames,
}: BudgetForecastProps) {
  const yearOptions = useMemo(() => {
    const calendarYear = new Date().getFullYear();
    return [
      ...new Set([
        ...years.map((y) => y.year),
        ...budgetDraftYearOptions(calendarYear),
      ]),
    ].sort((a, b) => b - a);
  }, [years]);

  const isMobile = useIsMobile();

  const { year, setYear, view, setView, editEntryId, setEditEntryId } =
    useBudgetYearUrl({
      fallbackYear: defaultYear,
      years: yearOptions,
      isMobile,
    });

  return (
    <BudgetForecastBody
      initialRows={initialRows}
      years={years}
      defaultYear={defaultYear}
      defaultMonth={defaultMonth}
      shell={shell}
      year={year}
      setYear={setYear}
      view={view}
      setView={setView}
      editEntryId={editEntryId}
      setEditEntryId={setEditEntryId}
      personNames={personNames}
    />
  );
}

type BudgetForecastBodyProps = BudgetForecastProps & {
  year: number;
  setYear: (year: number) => void;
  view: BudgetForecastView;
  setView: (view: BudgetForecastView) => void;
  editEntryId: string | null;
  setEditEntryId: (entryId: string | null) => void;
};

function localizedFocusPeriodLabel(
  year: number,
  months: number[],
  formatLocale: string,
): string {
  if (months.length === 0) return String(year);
  const monthLabel = (month: number) => formatMonthShort(month, formatLocale);
  if (months.length === 1) {
    return `${monthLabel(months[0] ?? 1)} ${year}`;
  }
  return `${monthLabel(months[0] ?? 1)}–${monthLabel(months.at(-1) ?? 1)} ${year}`;
}

function BudgetForecastBody({
  initialRows,
  years,
  defaultMonth,
  shell,
  year,
  setYear,
  view,
  setView,
  editEntryId,
  setEditEntryId,
  personNames,
}: BudgetForecastBodyProps) {
  const searchParams = useSearchParams();
  const copy = useFamilyWealthCopy();
  const scene = useIntroSceneCopy();
  const budgetCopy = useBudgetCopy();
  const forecast = budgetCopy.forecastPage;
  const { money, signed, expenseActual, formatLocale } = useFormatBaseMoney();
  const { locale } = useCaptainLocale();
  /** Same Web Share PDF capability as household snapshot. */
  const canSharePdf = useCanShareSnapshotPdf();
  const deepLinkEntry = resolveDeepLinkEntry(initialRows, year, editEntryId);
  const [rows, setRows] = useState(initialRows);
  const yearOptions = useMemo(() => {
    const fromRows = summarizeBudgetByYear(rows).map((y) => y.year);
    const fromProp = years.map((y) => y.year);
    return [...new Set([...fromProp, ...fromRows])].sort((a, b) => b - a);
  }, [rows, years]);
  const [sheetOpen, setSheetOpen] = useState(Boolean(deepLinkEntry));
  const [sheetMode, setSheetMode] = useState<"create" | "edit">(
    deepLinkEntry ? "edit" : "create",
  );
  const [activeEntry, setActiveEntry] = useState<BudgetEntryRow | null>(
    deepLinkEntry,
  );
  const [sheetMonth, setSheetMonth] = useState(
    deepLinkEntry?.month ?? defaultMonth,
  );
  const [sheetFlow, setSheetFlow] = useState<BudgetFlow>(
    deepLinkEntry?.flow ?? "expense",
  );
  const [sheetPrefill, setSheetPrefill] = useState<{
    category: string;
    entryKind: YearForecastLine["entryKind"];
    recurrence: YearForecastLine["recurrence"];
  } | null>(null);
  const [focusPlanned, setFocusPlanned] = useState(Boolean(deepLinkEntry));
  const [activeCell, setActiveCell] = useState<ForecastActiveCell | null>(
    deepLinkEntry ? forecastActiveCellFromEntry(deepLinkEntry) : null,
  );
  const [draftSheetOpen, setDraftSheetOpen] = useState(false);
  const [newLineOnly, setNewLineOnly] = useState(false);
  const [reclassifyLine, setReclassifyLine] = useState<YearForecastLine | null>(
    null,
  );
  const [reclassifySheetLine, setReclassifySheetLine] =
    useState<YearForecastLine | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sharingPdf, setSharingPdf] = useState(false);
  const [clearYearTarget, setClearYearTarget] = useState<number | null>(null);

  const calendar = useMemo(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() + 1 };
  }, []);

  const showNowBand = year === calendar.year;
  const highlightMonth = showNowBand ? calendar.month : undefined;

  const anchorMonth = useMemo(
    () =>
      resolveForecastAnchorMonth({
        year,
        currentYear: calendar.year,
        currentMonth: calendar.month,
      }),
    [year, calendar.year, calendar.month],
  );

  const personFilter = useMemo(
    () => parseHouseholdPersonFilter(searchParams.get(HOUSEHOLD_PERSON_QUERY)),
    [searchParams],
  );
  const visibleMonths = useMemo(
    () => buildForecastVisibleMonths(view, anchorMonth),
    [view, anchorMonth],
  );

  /** Focus period e.g. Aug–Okt 2026 — used in page H1 and panel title. */
  const focusPeriodLabel = useMemo(() => {
    if (view !== "focus") return undefined;
    return localizedFocusPeriodLabel(year, visibleMonths, formatLocale);
  }, [view, year, visibleMonths, formatLocale]);

  /** H1 is the page name. The year sits in the header; the period stays on the cards. */
  const pageTitle = shell.title;

  const yearForecast = useMemo(
    () => buildYearForecastTable(rows, year),
    [rows, year],
  );
  const periodScope = forecastVisiblePeriodScope({
    view,
    year,
    months: visibleMonths,
    monthLabel: (month) => formatMonthShort(month, formatLocale),
  });
  const periodIncome = sumMonthTotalsForMonths(
    yearForecast.income.monthTotals,
    visibleMonths,
  );
  const periodExpense = sumMonthTotalsForMonths(
    yearForecast.expense.monthTotals,
    visibleMonths,
  );
  const periodNet = sumMonthTotalsForMonths(
    yearForecast.netMonthTotals,
    visibleMonths,
  );
  const scopeLabel = (label: string) => `${label} · ${periodScope}`;
  const showPersonLabels = forecastTableHasMultiplePeople(yearForecast);

  const hasForecastLines = useMemo(
    () =>
      yearForecast.income.fixed.length +
        yearForecast.income.variable.length +
        yearForecast.income.oneTime.length +
        yearForecast.expense.fixed.length +
        yearForecast.expense.variable.length +
        yearForecast.expense.oneTime.length >
      0,
    [yearForecast],
  );

  const loggedMonthsInYear = useMemo(
    () => countBudgetLoggedMonthsInYear(rows, year),
    [rows, year],
  );

  const canExportPdf = useMemo(
    () => hasBudgetPlanPdfSignal(rows, year),
    [rows, year],
  );
  const showBuildPlan = useMemo(
    () => canOpenBudgetDraftFromActuals(rows, year, calendar.year),
    [rows, year, calendar.year],
  );
  const plannedInViewedYear = useMemo(
    () => countBudgetPlannedInYear(rows, year),
    [rows, year],
  );

  const pdfLabels = useMemo((): BudgetReportPdfLabels => {
    const p = budgetCopy.pdf;
    return {
      brand: p.brand,
      confidential: p.confidential,
      personalData: p.personalData,
      generatedTemplate: p.generatedTemplate,
      footer: p.footer,
      footerSecondary: p.footerSecondary,
      pageOf: p.pageOf,
      showingOf: p.showingOf,
      truncatedCsvHint: p.truncatedCsvHint,
      refTemplate: p.refTemplate,
      title: p.title,
      heroLabel: p.heroLabel,
      income: p.income,
      expenses: p.expenses,
      planLines: p.planLines,
      monthsPlanned: p.monthsPlanned,
      compositionTitle: p.compositionTitle,
      fixedBills: p.fixedBills,
      flexibleSpending: p.flexibleSpending,
      oneOff: p.oneOff,
      topExpensesTitle: p.topExpensesTitle,
      monthlyTitle: p.monthlyTitle,
      detailTitle: p.detailTitle,
      actualsTitle: p.actualsTitle,
      incomeActual: p.incomeActual,
      expenseActual: p.expenseActual,
      netActual: p.netActual,
      colMonth: p.colMonth,
      colIncome: p.colIncome,
      colExpenses: p.colExpenses,
      colNet: p.colNet,
      colCategory: p.colCategory,
      colKind: p.colKind,
      colFlow: p.colFlow,
      colAnnual: p.colAnnual,
      flowIncome: p.flowIncome,
      flowExpense: p.flowExpense,
      kindFixed: p.kindFixed,
      kindVariable: p.kindVariable,
      kindOneTime: p.kindOneTime,
    };
  }, [budgetCopy.pdf]);

  const categoryLabels = useMemo(() => {
    const labels: Record<string, string> = {};
    for (const row of rows) {
      if (row.year !== year) continue;
      if (labels[row.category] != null) continue;
      labels[row.category] = budgetCopy.categoryLabel(row.category);
    }
    return labels;
  }, [budgetCopy, rows, year]);

  const pdfInput = useMemo(
    () => ({
      rows,
      year,
      categoryLabels,
      locale,
      labels: pdfLabels,
    }),
    [categoryLabels, locale, pdfLabels, rows, year],
  );

  const exportPdf = useCallback(async () => {
    if (!canExportPdf) {
      toast.error(budgetCopy.toast.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const { exportBudgetReportPdf } = await loadBudgetReportPdf();
        const result = await exportBudgetReportPdf(pdfInput);
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: budgetCopy.toast.nothingToExport,
          pdfDownloaded: budgetCopy.toast.pdfDownloaded,
          pdfFailed: budgetCopy.toast.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(budgetCopy.toast.pdfFailed);
      }
    });
  }, [budgetCopy.toast, canExportPdf, pdfInput]);

  const sharePdf = useCallback(async () => {
    if (!canExportPdf || !canSharePdf) {
      toast.error(budgetCopy.toast.nothingToExport);
      return;
    }
    await withBusy(setSharingPdf, async () => {
      try {
        const { shareBudgetReportPdf } = await loadBudgetReportPdf();
        const result = await shareBudgetReportPdf(pdfInput, {
          title: pdfLabels.title,
          text: budgetCopy.pdf.shareText(year),
        });
        const toastMsg = budgetPdfShareToastForResult(result, {
          nothingToExport: budgetCopy.toast.nothingToExport,
          pdfDownloaded: budgetCopy.toast.pdfDownloaded,
          pdfFailed: budgetCopy.toast.pdfFailed,
          pdfShared: budgetCopy.toast.pdfShared,
          pdfShareFailed: budgetCopy.toast.pdfShareFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else if (toastMsg.type === "error") toast.error(toastMsg.message);
      } catch {
        toast.error(budgetCopy.toast.pdfShareFailed);
      }
    });
  }, [
    budgetCopy.pdf,
    budgetCopy.toast,
    canExportPdf,
    canSharePdf,
    pdfInput,
    pdfLabels.title,
    year,
  ]);

  const refreshForecastRows = useBudgetRefresh({
    scope: "forecast",
    onEntries: setRows,
  });

  useDeferredBudgetReconcile({
    year,
    onReconciled: refreshForecastRows,
  });

  function openDraftSheet() {
    if (sheetOpen) {
      handleSheetOpenChange(false);
      queueMicrotask(() => setDraftSheetOpen(true));
      return;
    }
    setDraftSheetOpen(true);
  }

  function openCreate(
    month?: number,
    flow: BudgetFlow = "expense",
    prefill?: {
      category: string;
      entryKind: YearForecastLine["entryKind"];
      recurrence: YearForecastLine["recurrence"];
    },
    isNewLine = false,
  ) {
    const targetMonth = defaultMonthForForecastCreate({
      cellMonth: month,
      year,
      currentYear: calendar.year,
      currentMonth: calendar.month,
    });
    if (draftSheetOpen) {
      setDraftSheetOpen(false);
    }
    setNewLineOnly(isNewLine);
    if (sheetOpen) {
      handleSheetOpenChange(false);
      queueMicrotask(() => {
        setSheetMode("create");
        setActiveEntry(null);
        setSheetFlow(flow);
        setSheetMonth(targetMonth);
        setSheetPrefill(prefill ?? null);
        setFocusPlanned(Boolean(prefill));
        setActiveCell(
          prefill
            ? {
                lineKey: `${flow}:${prefill.entryKind}:${prefill.recurrence ?? "once"}:${prefill.category}`,
                month: targetMonth,
              }
            : null,
        );
        setEditEntryId(null);
        setSheetOpen(true);
      });
      return;
    }
    setSheetMode("create");
    setActiveEntry(null);
    setSheetFlow(flow);
    setSheetMonth(targetMonth);
    setSheetPrefill(prefill ?? null);
    setFocusPlanned(Boolean(prefill));
    setActiveCell(
      prefill
        ? {
            lineKey: `${flow}:${prefill.entryKind}:${prefill.recurrence ?? "once"}:${prefill.category}`,
            month: targetMonth,
          }
        : null,
    );
    setEditEntryId(null);
    setSheetOpen(true);
  }

  function openEditEntry(entry: BudgetEntryRow, month?: number) {
    // Avoid default `month = entry.month` — React Compiler cannot reorder MemberExpression defaults.
    const targetMonth = month ?? entry.month;
    setNewLineOnly(false);
    setSheetMode("edit");
    setActiveEntry(entry);
    setSheetFlow(entry.flow);
    setSheetMonth(targetMonth);
    setSheetPrefill(null);
    setFocusPlanned(true);
    setActiveCell(forecastActiveCellFromEntry(entry, targetMonth));
    setEditEntryId(entry.id);
    setSheetOpen(true);
  }

  function openEditForCell(
    flow: BudgetFlow,
    line: YearForecastLine,
    month: number,
  ) {
    const match = resolveForecastCellEntry(rows, year, line, month);
    if (match) {
      // Spread cells resolve to the anchor row (e.g. quarterly Jul → Oct).
      // Edit the anchor month in the form so apply-scope / this-month save
      // the real DB row; keep activeCell on the clicked month for highlight.
      openEditEntry(match, month);
      return;
    }
    openCreate(
      month,
      flow,
      {
        category: line.category,
        entryKind: line.entryKind,
        recurrence: line.recurrence,
      },
      false,
    );
  }

  function handleSheetOpenChange(open: boolean) {
    setSheetOpen(open);
    if (!open) {
      setActiveCell(null);
      setFocusPlanned(false);
      setSheetPrefill(null);
      setEditEntryId(null);
      setNewLineOnly(false);
      setReclassifyLine(null);
    }
  }

  function handleRemoveLine(
    _flow: BudgetFlow,
    line: YearForecastLine,
    _deleted: number,
  ) {
    if (activeEntry && forecastLineMatchesRow(line, activeEntry, year)) {
      handleSheetOpenChange(false);
    }
    if (activeCell?.lineKey === line.key) {
      setActiveCell(null);
    }
    void refreshForecastRows();
  }

  function openReclassifySheet(line: YearForecastLine) {
    // Dedicated lightweight sheet for menu-driven reclassify (pure classification change)
    setReclassifySheetLine(line);
  }

  const clearYearDialog = (
    <BudgetClearYearDialog
      year={clearYearTarget ?? year}
      open={clearYearTarget != null}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setClearYearTarget(null);
      }}
      onCleared={(nextRows) => {
        if (nextRows) setRows(nextRows);
        void refreshForecastRows();
      }}
    />
  );

  const sheet = (
    <BudgetEntryFormSheet
      open={sheetOpen}
      mode={sheetMode}
      focus="forecast"
      defaultFlow={sheetFlow}
      entry={activeEntry}
      defaultYear={year}
      defaultMonth={sheetMonth}
      prefill={sheetPrefill}
      focusPlanned={focusPlanned}
      forecastRows={rows}
      newLineOnly={newLineOnly}
      reclassifyLine={reclassifyLine}
      onOpenChange={handleSheetOpenChange}
      onCreated={(entry) => {
        setRows((prev) => mergeBudgetEntry(prev, entry));
        setEditEntryId(entry.id);
        setActiveCell(forecastActiveCellFromEntry(entry));
        void refreshForecastRows();
      }}
      onUpdated={(entry) => {
        setRows((prev) => mergeBudgetEntry(prev, entry));
        setEditEntryId(entry.id);
        setActiveCell(forecastActiveCellFromEntry(entry));
        void refreshForecastRows();
      }}
      onBulkApplied={(entries) => {
        setRows((prev) => mergeBudgetEntries(prev, entries));
        const anchor =
          entries.find((entry) => entry.month === sheetMonth) ?? entries[0];
        if (anchor) {
          setEditEntryId(anchor.id);
          setActiveCell(forecastActiveCellFromEntry(anchor));
        }
        void refreshForecastRows();
      }}
      onDeleted={(entryId) => {
        setRows((prev) => prev.filter((r) => r.id !== entryId));
        setEditEntryId(null);
        setActiveCell(null);
        void refreshForecastRows();
      }}
      onReclassified={(result) => {
        if (reclassifyLine && result.entries?.length) {
          setRows((prev) =>
            applyReclassifyResultToRows(
              prev,
              reclassifyLine,
              year,
              result.entries ?? [],
            ),
          );
        } else if (result.entries?.length) {
          setRows((prev) => mergeBudgetEntries(prev, result.entries ?? []));
        }
        setReclassifyLine(null);
        void refreshForecastRows();
      }}
    />
  );

  const reclassifySheet = reclassifySheetLine ? (
    <BudgetReclassifySheet
      open={true}
      onOpenChange={(o) => {
        if (!o) setReclassifySheetLine(null);
      }}
      line={reclassifySheetLine}
      year={year}
      onReclassified={(result) => {
        if (reclassifySheetLine && result.entries?.length) {
          setRows((prev) =>
            applyReclassifyResultToRows(
              prev,
              reclassifySheetLine,
              year,
              result.entries ?? [],
            ),
          );
        } else if (result.entries?.length) {
          setRows((prev) => mergeBudgetEntries(prev, result.entries ?? []));
        }
        setReclassifySheetLine(null);
        void refreshForecastRows();
      }}
    />
  ) : null;

  const pdfBusy = exportingPdf || sharingPdf;

  const pageActions = (
    <BudgetForecastPageActions
      year={year}
      yearOptions={yearOptions}
      sheetOpen={sheetOpen}
      onYearChange={setYear}
      onSheetClose={() => handleSheetOpenChange(false)}
      forecastCopy={forecast}
      budgetCopy={budgetCopy}
      showBuildPlan={showBuildPlan}
      plannedInViewedYear={plannedInViewedYear}
      onOpenCreate={openCreate}
      onOpenDraftSheet={openDraftSheet}
      onClearYear={() => setClearYearTarget(year)}
      canExportPdf={canExportPdf}
      pdfBusy={pdfBusy}
      onExportPdf={exportPdf}
      onSharePdf={sharePdf}
      canSharePdf={canSharePdf}
    />
  );

  if (rows.length === 0) {
    return (
      <CaptainPageShell
        className="budget-page"
        eyebrow={shell.eyebrow}
        title={pageTitle}
        titleBadge={<HouseholdPersonFilterChip />}
        description={shell.description}
        wide
        compact
        showDescription
        actions={pageActions}
      >
        <CaptainEmptyState
          picture={<Illustration name="no-budget" />}
          title={scene.titles.s2}
          description={scene.bodies.s2}
        >
          <Button
            type="button"
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            onClick={() => openCreate(undefined, "expense", undefined, true)}
          >
            {copy.activationBudgetCta}
          </Button>
        </CaptainEmptyState>
        <div className="mt-4">
          <SavingsGoalsBudgetLink />
        </div>
        {sheet}
        {reclassifySheet}
        {clearYearDialog}
      </CaptainPageShell>
    );
  }

  return (
    <CaptainPageShell
      className="budget-page"
      eyebrow={shell.eyebrow}
      title={pageTitle}
      titleBadge={<HouseholdPersonFilterChip />}
      description={shell.description}
      wide
      compact
      showDescription
      actions={pageActions}
    >
      <div className="budget-forecast household-page-calm fleet-stagger">
        <BudgetForecastCompanionNotices
          rows={rows}
          year={year}
          personFilter={personFilter}
          highlightMonth={highlightMonth}
          anchorMonth={anchorMonth}
          defaultMonth={defaultMonth}
        />
        <CaptainAnswerHero
          testId="budget-forecast-answer"
          label={scopeLabel(forecast.kpiNetLabel)}
          tone={
            periodNet < 0 ? "negative" : periodNet === 0 ? "zero" : "neutral"
          }
          metaTone="read"
          meta={
            <>
              <span>
                {forecast.kpiIncomeLabel(year)}{" "}
                <span className="text-[var(--captain-gold)]">
                  <FormattedNumericText
                    text={money(periodIncome)}
                    zero="figure"
                  />
                </span>
              </span>
              <span aria-hidden>{" · "}</span>
              <span>
                {forecast.kpiExpensesLabel(year)}{" "}
                <FormattedNumericText
                  text={expenseActual(periodExpense)}
                  zero="figure"
                />
              </span>
            </>
          }
          value={
            <FormattedAmount
              text={signed(periodNet)}
              surface="hero"
              zero="figure"
            />
          }
          aside={
            <div className="budget-forecast-kpi-spark">
              <BudgetForecastSparkline
                values={budgetForecastSparkValues(yearForecast.netMonthTotals)}
                markIndex={
                  highlightMonth != null ? highlightMonth - 1 : undefined
                }
                width={168}
                height={40}
                tone="net"
              />
              <p className="captain-type-meta mt-1 text-muted-foreground">
                {forecast.kpiNetSpark}
              </p>
            </div>
          }
        />

        <BudgetYearForecastTable
          forecast={yearForecast}
          view={view}
          visibleMonths={visibleMonths}
          highlightMonth={highlightMonth}
          showNowBand={showNowBand}
          focusPeriodLabel={focusPeriodLabel}
          activeCell={activeCell}
          onSelectCell={openEditForCell}
          onToggleView={setView}
          loggedMonthsInYear={loggedMonthsInYear}
          showBuildPlanHint={loggedMonthsInYear > 0 && !hasForecastLines}
          onOpenBuildPlan={openDraftSheet}
          onRemoveLine={handleRemoveLine}
          onReclassifyLine={openReclassifySheet}
          personNames={personNames}
          showPersonLabels={showPersonLabels}
        />

        <div className="mt-1 flex flex-wrap items-center gap-x-4 border-t border-border/20 pt-3">
          <SavingsGoalsBudgetLink />
          <Link
            href={BUDGET_PLAIN_GUIDE_HELP_HREF}
            className="explain-number-link captain-touch inline-flex min-h-11 items-center gap-1 md:min-h-0"
            aria-label={budgetCopy.plainGuide.helpAria}
          >
            <HelpCircle className="size-3 opacity-50" aria-hidden />
            {budgetCopy.plainGuide.title}
          </Link>
        </div>

        <BudgetDraftFromActualsSheet
          year={year}
          rows={rows}
          currentYear={calendar.year}
          currentMonth={calendar.month}
          open={draftSheetOpen}
          onOpenChange={setDraftSheetOpen}
          onRequestClearYear={setClearYearTarget}
          onApplied={(entries, appliedYear) => {
            setRows(entries);
            if (appliedYear !== year) setYear(appliedYear);
            void refreshForecastRows();
            requestAnimationFrame(() => {
              document
                .getElementById("budget-year-forecast")
                ?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
        />

        {sheet}
        {reclassifySheet}
        {clearYearDialog}
      </div>
    </CaptainPageShell>
  );
}
