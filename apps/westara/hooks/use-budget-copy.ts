"use client";

import { useLocale, useTranslations } from "next-intl";
import { useMemo } from "react";

import {
  type BudgetApplyScope,
  resolveApplyScopeMonths,
} from "@/lib/captain/budget/budget-apply-scope-shared";
import type {
  BudgetEntryKind,
  BudgetFlow,
  BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import { toCaptainUiLocale } from "@/lib/i18n/app-request-locale-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

import { buildBudgetForecastCopy } from "./use-budget-copy-forecast";
import { buildBudgetInboxReceiptsCopy } from "./use-budget-copy-inbox-receipts";
import { useBudgetCopyLabels } from "./use-budget-copy-labels";
import { buildBudgetSpendCopy } from "./use-budget-copy-spend";

export function useBudgetCopy() {
  const t = useTranslations("budget");
  const tCash = useTranslations("cash");
  const formatLocale = formatLocaleForUiLocale(toCaptainUiLocale(useLocale()));

  const {
    categoryLabel,
    categoryHint,
    categoryDisplayLabel,
    entryKindLabel,
    entryKindHelp,
    entryKindShort,
    categoryPickerLabel,
    categoryPickerMeta,
    categoryClassificationChip,
    categoryDefaultsHint,
  } = useBudgetCopyLabels(t, tCash);

  return useMemo(() => {
    const forecast = buildBudgetForecastCopy({
      t,
      formatLocale,
      entryKindLabel,
      categoryLabel,
      categoryHint,
    });
    return {
      plainGuide: {
        title: t("plainGuide.title"),
        helpAria: t("plainGuide.helpAria"),
      },
      form: {
        spendCreateTitle: t("form.spendCreateTitle"),
        spendEditTitle: t("form.spendEditTitle"),
        forecastCreateIncome: t("form.forecastCreateIncome"),
        forecastCreateExpense: t("form.forecastCreateExpense"),
        forecastAddToLineIncome: t("form.forecastAddToLineIncome"),
        forecastAddToLineExpense: t("form.forecastAddToLineExpense"),
        forecastEdit: t("form.forecastEdit"),
        forecastSubtitleNewLine: (year: number) =>
          formatMessage(t.raw("form.forecastSubtitleNewLine"), {
            year: String(year),
          }),
        forecastSubtitleMonthValue: (year: number) =>
          formatMessage(t.raw("form.forecastSubtitleMonthValue"), {
            year: String(year),
          }),
        existingLineEditHint: t("form.existingLineEditHint"),
        existingLineCreateHint: t("form.existingLineCreateHint"),
        customCategoryName: t("form.customCategoryName"),
        customCategoryPlaceholder: t("form.customCategoryPlaceholder"),
        customCategoryHint: t("form.customCategoryHint"),
        createCustomCategory: t("form.createCustomCategory"),
        customCategoryFallback: t("form.customCategoryFallback"),
        reclassCarryNote: t("form.reclassCarryNote"),
        reclassCalloutTitle: t("form.reclassCalloutTitle"),
        reclassCalloutBody: t("form.reclassCalloutBody"),
        reclassMigrateWhole: t("form.reclassMigrateWhole"),
        reclassThisPeriodOnly: t("form.reclassThisPeriodOnly"),
        monthStart: t("form.monthStart"),
        saveSpend: t("form.saveSpend"),
        saveForecast: t("form.saveForecast"),
        advanced: t("form.advanced"),
        closeAria: t("form.closeAria"),
        applyScopeLegend: t("form.applyScopeLegend"),
        applyScopeMixedHint: t("form.applyScopeMixedHint"),
        applyScopeOptionLabel: (
          scope: BudgetApplyScope,
          anchorMonth: number,
          year: number,
        ) => {
          const monthShort = (month: number) =>
            new Date(2024, month - 1, 1).toLocaleString(formatLocale, {
              month: "short",
            });
          const months = resolveApplyScopeMonths(scope, anchorMonth);
          if (scope === "month") {
            return formatMessage(t.raw("form.applyScope.month"), {
              month: monthShort(anchorMonth),
            });
          }
          if (scope === "rest_of_year") {
            const last = months[months.length - 1] ?? anchorMonth;
            return formatMessage(t.raw("form.applyScope.restOfYear"), {
              year: String(year),
              from: monthShort(anchorMonth),
              to: monthShort(last),
              count: String(months.length),
            });
          }
          return formatMessage(t.raw("form.applyScope.fullYear"), {
            year: String(year),
            count: String(months.length),
          });
        },
        category: t("form.category"),
        categoryAria: t("form.categoryAria"),
        planned: t("form.planned"),
        expected: t("form.expected"),
        received: t("form.received"),
        spent: t("form.spent"),
        amountCurrency: t("form.amountCurrency"),
        amountCurrencySymbol: t("form.amountCurrencySymbol"),
        plannedAria: t("form.plannedAria"),
        expectedAria: t("form.expectedAria"),
        receivedAria: t("form.receivedAria"),
        spentAria: t("form.spentAria"),
        actual: t("form.actual"),
        actualAutoNote: t("form.actualAutoNote"),
        actualManualNote: t("form.actualManualNote"),
        pooledCategoryNote: t("form.pooledCategoryNote"),
        billType: t("form.billType"),
        incomeType: t("form.incomeType"),
        billTypeAria: t("form.billTypeAria"),
        incomeTypeAria: t("form.incomeTypeAria"),
        schedule: t("form.schedule"),
        scheduleAria: t("form.scheduleAria"),
        year: t("form.year"),
        month: t("form.month"),
        notes: t("form.notes"),
        notesPlaceholder: t("form.notesPlaceholder"),
        amountIs: (amountLabel: string) =>
          formatMessage(t.raw("form.amountIs"), { amountLabel }),
        cancel: t("form.cancel"),
        back: t("form.back"),
        saving: t("form.saving"),
        deleteLine: t("form.deleteLine"),
        clearMonthPlan: t("form.clearMonthPlan"),
        toastLineReclassified: (count: number) =>
          formatMessage(t.raw("form.toastLineReclassified"), {
            count: String(count),
          }),
        toastLineClassificationUpdated: t(
          "form.toastLineClassificationUpdated",
        ),
      },
      toast: {
        pickCategory: t("toast.pickCategory"),
        pickCategoryForRule: t("toast.pickCategoryForRule"),
        checkYearMonth: t("toast.checkYearMonth"),
        saved: t("toast.saved"),
        removed: t("toast.removed"),
        couldNotSave: t("toast.couldNotSave"),
        couldNotUpdate: t("toast.couldNotUpdate"),
        couldNotRemove: t("toast.couldNotRemove"),
        couldNotRemoveLine: t("toast.couldNotRemoveLine"),
        bulkUpdated: (count: number) =>
          formatMessage(t.raw("toast.bulkUpdated"), {
            count: String(count),
          }),
        lineRemoved: (count: number) =>
          formatMessage(t.raw("toast.lineRemoved"), {
            count: String(count),
          }),
        somethingWrong: t("toast.somethingWrong"),
        invalidAmount: (field: string) =>
          formatMessage(t.raw("toast.invalidAmount"), { field }),
        refreshFailed: t("toast.refreshFailed"),
        nothingToExport: t("toast.nothingToExport"),
        nothingToExportActuals: t("toast.nothingToExportActuals"),
        pdfDownloaded: t("toast.pdfDownloaded"),
        pdfFailed: t("toast.pdfFailed"),
        pdfShared: t("toast.pdfShared"),
        pdfShareFailed: t("toast.pdfShareFailed"),
      },
      delete: {
        title: t("delete.title"),
        description: t("delete.description"),
        confirm: t("delete.confirm"),
      },
      deleteMonth: {
        title: (period: string) =>
          formatMessage(t.raw("deleteMonth.title"), { period }),
        description: (category: string, period: string) =>
          formatMessage(t.raw("deleteMonth.description"), {
            category,
            period,
          }),
        confirm: t("deleteMonth.confirm"),
      },
      categoryBreakdown: {
        title: t("categoryBreakdown.title"),
        empty: (month: string) =>
          formatMessage(t.raw("categoryBreakdown.empty"), { month }),
        subtitle: (month: string, count: number) =>
          formatMessage(t.raw("categoryBreakdown.subtitle"), {
            month,
            count: String(count),
          }),
        hintAria: t("categoryBreakdown.hintAria"),
        planUsed: (pct: string) =>
          formatMessage(t.raw("categoryBreakdown.planUsed"), { pct }),
        categoryHintAria: (category: string) =>
          formatMessage(t.raw("categoryBreakdown.categoryHintAria"), {
            category,
          }),
        showCategoryAria: (category: string) =>
          formatMessage(t.raw("categoryBreakdown.showCategoryAria"), {
            category,
          }),
        clearCategoryAria: (category: string) =>
          formatMessage(t.raw("categoryBreakdown.clearCategoryAria"), {
            category,
          }),
        filterActiveBadge: t("categoryBreakdown.filterActiveBadge"),
        filterActiveBadgeTitle: t("categoryBreakdown.filterActiveBadgeTitle"),
        withoutActuals: (count: number) =>
          t("categoryBreakdown.withoutActuals", { count }),
        shareLine: (pct: string, flow: BudgetFlow, planned: string) =>
          formatMessage(
            t.raw(
              flow === "income"
                ? "categoryBreakdown.shareOfIncome"
                : "categoryBreakdown.shareOfSpend",
            ),
            { pct, planned },
          ),
        varianceLine: (variance: string, pct?: number) =>
          pct != null
            ? formatMessage(t.raw("categoryBreakdown.varianceWithPct"), {
                variance,
                pct: String(pct),
              })
            : formatMessage(t.raw("categoryBreakdown.varianceVsPlanned"), {
                variance,
              }),
        pooledLabel: t("categoryBreakdown.pooledLabel"),
        pooledActualsTip: t("categoryBreakdown.pooledActualsTip"),
        plannedOnlyTip: t("categoryBreakdown.plannedOnlyTip"),
        planOnlyBadge: t("categoryBreakdown.planOnlyBadge"),
        multiLineHint: (count: number, category: string) =>
          formatMessage(t.raw("categoryBreakdown.multiLineHint"), {
            count: String(count),
            category,
          }),
      },
      categorySummary: {
        title: t("categorySummary.title"),
        titleYear: t("categorySummary.titleYear"),
        unbookedShow: t("categorySummary.unbookedShow"),
        unbookedHide: t("categorySummary.unbookedHide"),
        lensAria: t("categorySummary.lensAria"),
        lensPlan: t("categorySummary.lensPlan"),
        lensShare: t("categorySummary.lensShare"),
        noPlanMeta: t("categorySummary.noPlanMeta"),
        subtitle: (month: string, count: number) =>
          formatMessage(t.raw("categorySummary.subtitle"), {
            month,
            count: String(count),
          }),
        categoryColumn: t("categorySummary.categoryColumn"),
        filterAll: t("categorySummary.filterAll"),
        filterOffPlan: t("categorySummary.filterOffPlan"),
        filterOffPlanOnly: t("categorySummary.filterOffPlanOnly"),
        flowFilterAria: t("categorySummary.flowFilterAria"),
        selectedLabel: t("categorySummary.selectedLabel"),
        clearAll: t("categorySummary.clearAll"),
        clearCategoryAria: (category: string) =>
          formatMessage(t.raw("categorySummary.clearCategoryAria"), {
            category,
          }),
        plannedColumnHelp: t("categorySummary.plannedColumnHelp"),
        actualColumnHelp: t("categorySummary.actualColumnHelp"),
        varianceColumnHelp: t("categorySummary.varianceColumnHelp"),
        shareColumn: t("categorySummary.shareColumn"),
        shareColumnHelp: t("categorySummary.shareColumnHelp"),
        progressColumn: t("categorySummary.progressColumn"),
        progressColumnHelp: t("categorySummary.progressColumnHelp"),
        progressNoPlan: t("categorySummary.progressNoPlan"),
        progressAria: (category: string) =>
          formatMessage(t.raw("categorySummary.progressAria"), { category }),
        shareCellTitle: (pct: string, section: string) =>
          formatMessage(t.raw("categorySummary.shareCellTitle"), {
            pct,
            section,
          }),
        totalsLabel: (section: string) =>
          formatMessage(t.raw("categorySummary.totalsLabel"), { section }),
        chapterMonth: (scope: string, month: string) =>
          formatMessage(t.raw("categorySummary.chapterMonth"), {
            scope,
            month,
          }),
        chapterYear: (scope: string, year: number) =>
          formatMessage(t.raw("categorySummary.chapterYear"), {
            scope,
            year: String(year),
          }),
        rowTotalAria: (category: string) =>
          formatMessage(t.raw("categorySummary.rowTotalAria"), { category }),
        planLinesMeta: (count: number) =>
          formatMessage(t.raw("categorySummary.planLinesMeta"), {
            count: String(count),
          }),
        transferBookingCount: (count: number) =>
          count === 1
            ? t("categorySummary.transferBookingCountOne")
            : formatMessage(t.raw("categorySummary.transferBookingCount"), {
                count: String(count),
              }),
        planLinesTitle: t("categorySummary.planLinesTitle"),
        noMatches: t("categorySummary.noMatches"),
        sortResetTitle: t("categorySummary.sortResetTitle"),
        sortResetLabel: (column: string, dir: string) =>
          formatMessage(t.raw("categorySummary.sortResetLabel"), {
            column,
            dir,
          }),
        showTrend: t("categorySummary.showTrend"),
        hideTrend: t("categorySummary.hideTrend"),
        showCards: t("categorySummary.showCards"),
        hideCards: t("categorySummary.hideCards"),
        cardViewAria: t("categorySummary.cardViewAria"),
        viewCards: t("categorySummary.viewCards"),
        viewTable: t("categorySummary.viewTable"),
        layoutAria: t("categorySummary.layoutAria"),
        trendToggleAria: t("categorySummary.trendToggleAria"),
        filterBanner: (category: string) =>
          formatMessage(t.raw("categorySummary.filterBanner"), { category }),
        filterBannerAria: t("categorySummary.filterBannerAria"),
        scrollToTransactions: t("categorySummary.scrollToTransactions"),
        escapeHint: t("categorySummary.escapeHint"),
        prevCategoryAria: (category: string) =>
          formatMessage(t.raw("categorySummary.prevCategoryAria"), {
            category,
          }),
        nextCategoryAria: (category: string) =>
          formatMessage(t.raw("categorySummary.nextCategoryAria"), {
            category,
          }),
        filterEmptyTitle: t("categorySummary.filterEmptyTitle"),
        viewFilterEmptyTitle: t("categorySummary.viewFilterEmptyTitle"),
        viewFilterEmptyDescription: t(
          "categorySummary.viewFilterEmptyDescription",
        ),
        filterEmptyDescription: (category: string) =>
          formatMessage(t.raw("categorySummary.filterEmptyDescription"), {
            category,
          }),
        filterEmptyDescriptionYear: (category: string, year: number) =>
          formatMessage(t.raw("categorySummary.filterEmptyDescriptionYear"), {
            category,
            year,
          }),
        filterEmptyClear: t("categorySummary.filterEmptyClear"),
        filterLoadingTitle: t("categorySummary.filterLoadingTitle"),
        filterLoadingDescription: (category: string) =>
          formatMessage(t.raw("categorySummary.filterLoadingDescription"), {
            category,
          }),
      },
      flowHelp: (flow: BudgetFlow) =>
        flow === "income" ? t("flow.incomeHelp") : t("flow.expenseHelp"),
      flowLabel: (flow: BudgetFlow) =>
        flow === "income" ? t("flow.income") : t("flow.expense"),
      entryKindLabel,
      entryKindHelp,
      entryKindShort,
      recurrenceLabel: (recurrence: BudgetRecurrence) =>
        t(`recurrence.${recurrence}`),
      recurrenceHelp: (recurrence: BudgetRecurrence) =>
        t(`recurrenceHelp.${recurrence}`),
      recurrenceAmountLabel: (recurrence: BudgetRecurrence, flow: BudgetFlow) =>
        t(`recurrenceAmount.${flow}.${recurrence}`),
      monthFieldHelp: (
        entryKind: BudgetEntryKind,
        recurrence: BudgetRecurrence,
      ) => {
        if (entryKind === "variable" || entryKind === "one_time") {
          return t("monthField.variableOrOneTime");
        }
        if (recurrence === "monthly") return t("monthField.monthly");
        return t("monthField.scheduled");
      },
      forecastSectionHelp: (
        section:
          | "income"
          | "fixedIncome"
          | "variableIncome"
          | "fixed"
          | "variable"
          | "one_time"
          | "oneOffIncome",
      ) => t(`forecastSection.${section}`),
      forecastKpi: {
        income: t("forecastKpi.income"),
        expenses: t("forecastKpi.expenses"),
        netSurplus: t("forecastKpi.netSurplus"),
      },
      spendKpi: {
        netCashFlow: t("spendKpi.netCashFlow"),
      },
      categoryLabel,
      categoryHint,
      categoryDisplayLabel,
      categoryPickerLabel,
      categoryPickerMeta,
      categoryClassificationChip,
      categoryDefaultsHint,
      recentActivity: t("recentActivity"),
      recentActivityHint: t("recentActivityHint"),
      recentActivityHintAria: t("recentActivityHintAria"),
      recentActivityFilteredHint: (category: string, yearRange: string) =>
        formatMessage(t.raw("recentActivityFilteredHint"), {
          category,
          yearRange,
        }),
      recentActivityFilteredEmpty: (category: string, yearRange: string) =>
        formatMessage(t.raw("recentActivityFilteredEmpty"), {
          category,
          yearRange,
        }),
      recentActivityEmpty: t("recentActivityEmpty"),
      forecastPage: forecast.forecastPage,
      pdf: forecast.pdf,
      actualsPdf: forecast.actualsPdf,
      forecastTooltip: forecast.forecastTooltip,
      offlineExplainer: forecast.offlineExplainer,
      forecastCell: forecast.forecastCell,
      fieldHelp: {
        helpAria: (label: string) =>
          formatMessage(t.raw("fieldHelp.helpAria"), { label }),
        aboutAria: (title: string) =>
          formatMessage(t.raw("fieldHelp.aboutAria"), { title }),
      },
      flowToggle: {
        legend: t("flowToggle.legend"),
        incomeHint: t("flowToggle.incomeHint"),
        expenseHint: t("flowToggle.expenseHint"),
      },
      ...buildBudgetSpendCopy({ t }),
      ...buildBudgetInboxReceiptsCopy({ t, formatLocale }),
      forecastGrid: forecast.forecastGrid,
      forecastTrailingColumnLabel: forecast.forecastTrailingColumnLabel,
      forecastTrailingColumnAria: forecast.forecastTrailingColumnAria,
      draftFromActuals: forecast.draftFromActuals,
    };
  }, [
    t,
    formatLocale,
    categoryLabel,
    categoryHint,
    categoryDisplayLabel,
    categoryPickerLabel,
    categoryPickerMeta,
    categoryClassificationChip,
    categoryDefaultsHint,
    entryKindLabel,
    entryKindHelp,
    entryKindShort,
  ]);
}

export type BudgetCopy = ReturnType<typeof useBudgetCopy>;
