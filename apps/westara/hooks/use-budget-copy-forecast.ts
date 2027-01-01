import type { useTranslations } from "next-intl";

import type {
  BudgetEntryKind,
  BudgetFlow,
} from "@/lib/captain/budget/budget-categories-shared";
import { createBudgetForecastCellCopy } from "@/lib/captain/budget/budget-forecast-cell-copy-shared";
import type { BudgetForecastView } from "@/lib/captain/budget/budget-forecast-view-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetTranslator = ReturnType<typeof useTranslations<"budget">>;

type BudgetForecastCopyDeps = {
  t: BudgetTranslator;
  formatLocale: string;
  entryKindLabel: (kind: BudgetEntryKind, flow?: BudgetFlow) => string;
  categoryLabel: (category: string) => string;
  categoryHint: (category: string) => string | undefined;
};

export function buildBudgetForecastCopy({
  t,
  formatLocale,
  entryKindLabel,
  categoryLabel,
  categoryHint,
}: BudgetForecastCopyDeps) {
  return {
    forecastPage: {
      // Use raw + formatMessage (not t()) so ICU {year} never throws on HMR
      // when a stale catalog still has the longer “Geplant rein ({year})” form.
      // Current strings omit {year}; extra vars are ignored.
      kpiIncomeLabel: (year: number) =>
        formatMessage(String(t.raw("forecastPage.kpiIncomeLabel") || ""), {
          year: String(year),
        }) || "Income",
      kpiExpensesLabel: (year: number) =>
        formatMessage(String(t.raw("forecastPage.kpiExpensesLabel") || ""), {
          year: String(year),
        }) || "Expenses",
      kpiNetLabel: t("forecastPage.kpiNetLabel"),
      kpiNetSpark: t("forecastPage.kpiNetSpark"),
      kpiSavingsLabel: t.has("forecastPage.kpiSavingsLabel")
        ? t("forecastPage.kpiSavingsLabel")
        : "Savings 90d",
      kpiGravityLabel: t.has("forecastPage.kpiGravityLabel")
        ? t("forecastPage.kpiGravityLabel")
        : "Top spend",
      savingsWindow30: (value: string) =>
        formatMessage(
          String(
            t.has("forecastPage.savingsHint30")
              ? t.raw("forecastPage.savingsHint30")
              : "30d {value}",
          ),
          { value, d30: value },
        ),
      savingsWindow365: (value: string) =>
        formatMessage(
          String(
            t.has("forecastPage.savingsHint365")
              ? t.raw("forecastPage.savingsHint365")
              : "365d {value}",
          ),
          { value, d365: value },
        ),
      need90Days: t.has("forecastPage.need90Days")
        ? t("forecastPage.need90Days")
        : t.has("spendPage.need90Days")
          ? t("spendPage.need90Days")
          : "Need 90 days of Actuals",
      categorizeFirst: t.has("forecastPage.categorizeFirst")
        ? t("forecastPage.categorizeFirst")
        : t.has("spendPage.categorizeFirst")
          ? t("spendPage.categorizeFirst")
          : "Categorize first",
      importWorkbook: t("forecastPage.importWorkbook"),
      buildPlanToolbar: t("forecastPage.buildPlanToolbar"),
      buildPlanToolbarShort: t("forecastPage.buildPlanToolbarShort"),
      buildPlanToolbarAria: (year: number) =>
        formatMessage(t.raw("forecastPage.buildPlanToolbarAria"), {
          year: String(year),
        }),
      addLine: t("forecastPage.addLine"),
      addLineShort: t("forecastPage.addLineShort"),
      addLineAria: t("forecastPage.addLineAria"),
      exportPdf: t("forecastPage.exportPdf"),
      exportPdfAria: (year: number) =>
        formatMessage(t.raw("forecastPage.exportPdfAria"), {
          year: String(year),
        }),
      exportPdfPreparing: t("forecastPage.exportPdfPreparing"),
      sharePdf: t("forecastPage.sharePdf"),
      sharePdfAria: (year: number) =>
        formatMessage(t.raw("forecastPage.sharePdfAria"), {
          year: String(year),
        }),
      exportMenuAria: t("forecastPage.exportMenuAria"),
      actionsMenuAria: t("forecastPage.actionsMenuAria"),
      clearYearPlan: (year: number) =>
        formatMessage(t.raw("forecastPage.clearYearPlan"), {
          year: String(year),
        }),
    },
    pdf: {
      title: t("pdf.title"),
      heroLabel: t("pdf.heroLabel"),
      income: t("pdf.income"),
      expenses: t("pdf.expenses"),
      planLines: t("pdf.planLines"),
      monthsPlanned: t("pdf.monthsPlanned"),
      compositionTitle: t("pdf.compositionTitle"),
      fixedBills: t("pdf.fixedBills"),
      flexibleSpending: t("pdf.flexibleSpending"),
      oneOff: t("pdf.oneOff"),
      topExpensesTitle: t("pdf.topExpensesTitle"),
      monthlyTitle: t("pdf.monthlyTitle"),
      detailTitle: t("pdf.detailTitle"),
      actualsTitle: t("pdf.actualsTitle"),
      incomeActual: t("pdf.incomeActual"),
      expenseActual: t("pdf.expenseActual"),
      netActual: t("pdf.netActual"),
      colMonth: t("pdf.colMonth"),
      colIncome: t("pdf.colIncome"),
      colExpenses: t("pdf.colExpenses"),
      colNet: t("pdf.colNet"),
      colCategory: t("pdf.colCategory"),
      colKind: t("pdf.colKind"),
      colFlow: t("pdf.colFlow"),
      colAnnual: t("pdf.colAnnual"),
      flowIncome: t("pdf.flowIncome"),
      flowExpense: t("pdf.flowExpense"),
      kindFixed: t("pdf.kindFixed"),
      kindVariable: t("pdf.kindVariable"),
      kindOneTime: t("pdf.kindOneTime"),
      brand: t("pdf.brand"),
      confidential: t("pdf.confidential"),
      personalData: t("pdf.personalData"),
      generatedTemplate: t.raw("pdf.generated") as string,
      footer: t("pdf.footer"),
      footerSecondary: t("pdf.footerSecondary"),
      pageOf: t.raw("pdf.pageOf") as string,
      showingOf: t.raw("pdf.showingOf") as string,
      truncatedCsvHint: t("pdf.truncatedCsv"),
      refTemplate: t.raw("pdf.ref") as string,
      shareText: (year: number) =>
        formatMessage(t.raw("pdf.shareText"), { year: String(year) }),
    },
    actualsPdf: {
      title: t("actualsPdf.title"),
      heroLabel: t("actualsPdf.heroLabel"),
      income: t("actualsPdf.income"),
      expenses: t("actualsPdf.expenses"),
      planUsed: t("actualsPdf.planUsed"),
      categories: t("actualsPdf.categories"),
      topExpensesTitle: t("actualsPdf.topExpensesTitle"),
      detailTitle: t("actualsPdf.detailTitle"),
      planVsActualTitle: t("actualsPdf.planVsActualTitle"),
      incomePlanned: t("actualsPdf.incomePlanned"),
      expensePlanned: t("actualsPdf.expensePlanned"),
      netPlanned: t("actualsPdf.netPlanned"),
      colCategory: t("actualsPdf.colCategory"),
      colFlow: t("actualsPdf.colFlow"),
      colPlanned: t("actualsPdf.colPlanned"),
      colActual: t("actualsPdf.colActual"),
      colVariance: t("actualsPdf.colVariance"),
      colShare: t("actualsPdf.colShare"),
      flowIncome: t("actualsPdf.flowIncome"),
      flowExpense: t("actualsPdf.flowExpense"),
      truncatedCsvHint: t("actualsPdf.truncatedCsv"),
    },
    forecastTooltip: {
      source: t("forecastTooltip.source"),
      net: t("forecastTooltip.net"),
      netAria: (period: string, amount: string) =>
        formatMessage(t.raw("forecastTooltip.netAria"), { period, amount }),
    },
    forecastCell: createBudgetForecastCellCopy({
      messages: {
        periodLabel: t.raw("forecastTooltip.periodLabel"),
        spreadAnchor: t.raw("forecastTooltip.spreadAnchor"),
        spreadFrom: t.raw("forecastTooltip.spreadFrom"),
        updated: t.raw("forecastTooltip.updated"),
        clickToEdit: t("forecastTooltip.clickToEdit"),
        clickToAdd: t("forecastTooltip.clickToAdd"),
        clickToAddForMonth: t("forecastTooltip.clickToAddForMonth"),
        clickToEditLine: t("forecastTooltip.clickToEditLine"),
        nothingPlannedForMonth: t("forecastTooltip.nothingPlannedForMonth"),
        noChargeThisMonth: t.raw("forecastTooltip.noChargeThisMonth"),
        ariaNothingPlanned: t("forecastTooltip.ariaNothingPlanned"),
        ariaHasNotes: t("forecastTooltip.ariaHasNotes"),
      },
      formatLocale,
      entryKindLabel,
      recurrenceLabel: (recurrence) => t(`recurrence.${recurrence}`),
      categoryLabel,
      categoryHint,
      plannedAmountLabel: t("form.planned"),
      expectedAmountLabel: t("form.expected"),
    }),
    forecastGrid: {
      steadyPerMonth: String(
        t.raw("forecastGrid.steadyPerMonth") || "{amount} per month",
      ),
      /** Focus view headline — period e.g. “Jul–Sep 2026”. */
      nearTermPlan: (period: string) =>
        formatMessage(String(t.raw("forecastGrid.nearTermPlan") || ""), {
          period,
        }),
      /** Full-year headline with year in the title (no redundant subtitle). */
      yearForecast: (year: number) =>
        formatMessage(String(t.raw("forecastGrid.yearForecast") || ""), {
          year: String(year),
        }),
      emptyBuildPlan: (year: number) =>
        t("forecastGrid.emptyBuildPlan", { year: String(year) }),
      emptyNoLines: (year: number) =>
        formatMessage(t.raw("forecastGrid.emptyNoLines"), {
          year: String(year),
        }),
      buildYearPlan: t("forecastGrid.buildYearPlan"),
      category: t("forecastGrid.category"),
      netSurplus: t("forecastGrid.netSurplus"),
      netSurplusHelp: t("forecastGrid.netSurplusHelp"),
      subtotal: (label: string) =>
        formatMessage(t.raw("forecastGrid.subtotal"), { label }),
      sections: {
        income: t("forecastGrid.sections.income"),
        expenses: t("forecastGrid.sections.expenses"),
        fixedIncome: t("forecastGrid.sections.fixedIncome"),
        variableIncome: t("forecastGrid.sections.variableIncome"),
        oneOffIncome: t("forecastGrid.sections.oneOffIncome"),
        fixedBills: t("forecastGrid.sections.fixedBills"),
        flexibleSpending: t("forecastGrid.sections.flexibleSpending"),
        spending: t("forecastGrid.sections.spending"),
        oneOff: t("forecastGrid.sections.oneOff"),
      },
      trailing: {
        annual: t("forecastGrid.trailing.annual"),
        total: t("forecastGrid.trailing.total"),
        monthTotal: (count: number) =>
          formatMessage(t.raw("forecastGrid.trailing.monthTotal"), {
            count: String(count),
          }),
        monthTotalAria: (count: number) =>
          formatMessage(t.raw("forecastGrid.trailing.monthTotalAria"), {
            count: String(count),
          }),
      },
      viewFlip: {
        label: (view: BudgetForecastView) =>
          view === "focus"
            ? t("forecastGrid.viewFlip.showFullYear")
            : t("forecastGrid.viewFlip.showNext3Months"),
        ariaLabel: (view: BudgetForecastView) =>
          view === "focus"
            ? t("forecastGrid.viewFlip.ariaFullYear")
            : t("forecastGrid.viewFlip.ariaNext3Months"),
        focusOption: t("forecastGrid.viewFlip.focusOption"),
        yearOption: t("forecastGrid.viewFlip.yearOption"),
        ariaGroup: t("forecastGrid.viewFlip.ariaGroup"),
      },
      subtotalsToggle: {
        label: t("forecastGrid.subtotalsToggle.label"),
        hideAria: t("forecastGrid.subtotalsToggle.hideAria"),
        showAria: t("forecastGrid.subtotalsToggle.showAria"),
        hideTitle: t("forecastGrid.subtotalsToggle.hideTitle"),
        showTitle: t("forecastGrid.subtotalsToggle.showTitle"),
      },
      fullscreen: {
        open: t("forecastGrid.fullscreen.open"),
        close: t("forecastGrid.fullscreen.close"),
        allMonths: t("forecastGrid.fullscreen.allMonths"),
      },
      perMonthAvg: (amount: string) =>
        formatMessage(
          String(t.raw("forecastGrid.perMonthAvg") || "Ø {amount}/Mo."),
          { amount },
        ),
      now: t("forecastGrid.now"),
      monthlyPlanAria: (category: string) =>
        formatMessage(t.raw("forecastGrid.monthlyPlanAria"), { category }),
      removePlanLine: t("forecastGrid.removePlanLine"),
      removePlanLineAria: (category: string) =>
        formatMessage(t.raw("forecastGrid.removePlanLineAria"), {
          category,
        }),
      reclassifyLine: t("forecastGrid.reclassifyLine"),
      reclassifyLineAria: t("forecastGrid.reclassifyLineAria"),
      reclassifySheet: {
        title: t("forecastGrid.reclassifySheet.title"),
        subtitle: (category: string) =>
          formatMessage(t.raw("forecastGrid.reclassifySheet.subtitle"), {
            category,
          }),
        billType: t("forecastGrid.reclassifySheet.billType"),
        schedule: t("forecastGrid.reclassifySheet.schedule"),
        scopeLegend: t("forecastGrid.reclassifySheet.scopeLegend"),
        callout: t("forecastGrid.reclassifySheet.callout"),
        confirm: t("forecastGrid.reclassifySheet.confirm"),
        success: (moved: number) =>
          formatMessage(t.raw("forecastGrid.reclassifySheet.success"), {
            moved: String(moved),
          }),
      },
      deleteLine: {
        title: (category: string, year: number) =>
          formatMessage(t.raw("forecastGrid.deleteLine.title"), {
            category,
            year: String(year),
          }),
        description: (category: string, year: number) =>
          formatMessage(t.raw("forecastGrid.deleteLine.description"), {
            category,
            year: String(year),
          }),
        confirm: t("forecastGrid.deleteLine.confirm"),
        toast: (count: number) =>
          formatMessage(t.raw("forecastGrid.deleteLine.toast"), {
            count: String(count),
          }),
      },
      empty: {
        title: t("forecastGrid.empty.title"),
        description: t("forecastGrid.empty.description"),
      },
      toolbar: {
        yearAria: t("forecastGrid.toolbar.yearAria"),
        exportCsv: t("forecastGrid.toolbar.exportCsv"),
        exportCsvAria: t("forecastGrid.toolbar.exportCsvAria"),
      },
      kpi: {
        planned: (month: string) =>
          formatMessage(t.raw("forecastGrid.kpi.planned"), { month }),
        actual: (month: string) =>
          formatMessage(t.raw("forecastGrid.kpi.actual"), { month }),
        variance: t("forecastGrid.kpi.variance"),
        ytd: (year: number, actual: string, planned: string) =>
          formatMessage(t.raw("forecastGrid.kpi.ytd"), {
            year: String(year),
            actual,
            planned,
          }),
      },
      table: {
        category: t("forecastGrid.table.category"),
        planned: t("forecastGrid.table.planned"),
        actual: t("forecastGrid.table.actual"),
        delta: t("forecastGrid.table.delta"),
      },
      noEntries: (month: string, year: number) =>
        formatMessage(t.raw("forecastGrid.noEntries"), {
          month,
          year: String(year),
        }),
      categoriesAria: t("forecastGrid.categoriesAria"),
    },
    forecastTrailingColumnLabel: (
      view: BudgetForecastView,
      monthCount: number,
    ) => {
      if (view === "year") return t("forecastGrid.trailing.annual");
      if (monthCount <= 1) return t("forecastGrid.trailing.total");
      return formatMessage(t.raw("forecastGrid.trailing.monthTotal"), {
        count: String(monthCount),
      });
    },
    forecastTrailingColumnAria: (
      view: BudgetForecastView,
      monthCount: number,
    ) => {
      if (view === "year") return t("forecastGrid.trailing.annual");
      if (monthCount <= 1) return t("forecastGrid.trailing.total");
      return formatMessage(t.raw("forecastGrid.trailing.monthTotalAria"), {
        count: String(monthCount),
      });
    },
    draftFromActuals: {
      title: (year: number) =>
        formatMessage(t.raw("draftFromActuals.title"), {
          year: String(year),
        }),
      sheetDescription: t("draftFromActuals.sheetDescription"),
      sheetDescriptionNextYear: t("draftFromActuals.sheetDescriptionNextYear"),
      yearLabel: t("draftFromActuals.yearLabel"),
      yearAria: t("draftFromActuals.yearAria"),
      yearThisYear: t("draftFromActuals.yearThisYear"),
      yearNextYear: t("draftFromActuals.yearNextYear"),
      nextYearScopeHint: t("draftFromActuals.nextYearScopeHint"),
      clearYear: (year: number) =>
        formatMessage(t.raw("draftFromActuals.clearYear"), {
          year: String(year),
        }),
      clearYearTitle: (year: number) =>
        formatMessage(t.raw("draftFromActuals.clearYearTitle"), {
          year: String(year),
        }),
      clearYearDescription: (year: number) =>
        formatMessage(t.raw("draftFromActuals.clearYearDescription"), {
          year: String(year),
        }),
      clearYearConfirm: (year: number) =>
        formatMessage(t.raw("draftFromActuals.clearYearConfirm"), {
          year: String(year),
        }),
      scopeLabel: t("draftFromActuals.scopeLabel"),
      scopeAria: t("draftFromActuals.scopeAria"),
      scopeFullYearHint: t("draftFromActuals.scopeFullYearHint"),
      scopeActualsOnlyHint: t("draftFromActuals.scopeActualsOnlyHint"),
      scopeOptions: [
        {
          value: "actuals_only" as const,
          label: t("draftFromActuals.scopeOptions.actualsOnly"),
        },
        {
          value: "full_year" as const,
          label: t("draftFromActuals.scopeOptions.fullYear"),
        },
      ],
      emptyMonthsLabel: t("draftFromActuals.emptyMonthsLabel"),
      projectionAria: t("draftFromActuals.projectionAria"),
      extrapolationOptions: [
        {
          value: "by_entry_kind" as const,
          label: t("draftFromActuals.extrapolationOptions.byEntryKind"),
        },
        {
          value: "average" as const,
          label: t("draftFromActuals.extrapolationOptions.average"),
        },
        {
          value: "last_month" as const,
          label: t("draftFromActuals.extrapolationOptions.lastMonth"),
        },
      ],
      extrapolationHint: (method: string) => {
        if (method === "by_entry_kind")
          return t("draftFromActuals.extrapolationHints.byEntryKind");
        if (method === "average")
          return t("draftFromActuals.extrapolationHints.average");
        return t("draftFromActuals.extrapolationHints.lastMonth");
      },
      mergeLabel: t("draftFromActuals.mergeLabel"),
      mergeAria: t("draftFromActuals.mergeAria"),
      mergeOptions: [
        {
          value: "replace" as const,
          label: t("draftFromActuals.mergeOptions.replace"),
        },
        {
          value: "fill_gaps" as const,
          label: t("draftFromActuals.mergeOptions.fillGaps"),
        },
      ],
      includeExpenses: t("draftFromActuals.includeExpenses"),
      includeExpensesHint: t("draftFromActuals.includeExpensesHint"),
      includeIncome: t("draftFromActuals.includeIncome"),
      includeIncomeHint: t("draftFromActuals.includeIncomeHint"),
      skipTransfers: t("draftFromActuals.skipTransfers"),
      skipTransfersHint: t("draftFromActuals.skipTransfersHint"),
      excludeCurrentMonth: t("draftFromActuals.excludeCurrentMonth"),
      excludeCurrentMonthHint: (month: string) =>
        formatMessage(t.raw("draftFromActuals.excludeCurrentMonthHint"), {
          month,
        }),
      transfersSkipped: (count: number) =>
        formatMessage(t.raw("draftFromActuals.transfersSkipped"), {
          count: String(count),
        }),
      oneOffsBlank: (count: number) =>
        formatMessage(t.raw("draftFromActuals.oneOffsBlank"), {
          count: String(count),
        }),
      applyToForecast: t("draftFromActuals.applyToForecast"),
      applyFooter: t("draftFromActuals.applyFooter"),
      toast: {
        nothingTitle: t("draftFromActuals.toast.nothingTitle"),
        nothingDescription: t("draftFromActuals.toast.nothingDescription"),
        applied: (created: number, updated: number) =>
          formatMessage(t.raw("draftFromActuals.toast.applied"), {
            created: String(created),
            updated: String(updated),
          }),
        applyFailed: t("draftFromActuals.toast.applyFailed"),
        yearCleared: (year: number, count: number) =>
          formatMessage(t.raw("draftFromActuals.toast.yearCleared"), {
            year: String(year),
            count: String(count),
          }),
        clearFailed: t("draftFromActuals.toast.clearFailed"),
      },
      preview: {
        title: t("draftFromActuals.preview.title"),
        emptySubtitle: t("draftFromActuals.preview.emptySubtitle"),
        emptyFooter: t("draftFromActuals.preview.emptyFooter"),
        fullYearSubtitle: t("draftFromActuals.preview.fullYearSubtitle"),
        actualsOnlySubtitle: t("draftFromActuals.preview.actualsOnlySubtitle"),
        netPlanTotal: (months: string) =>
          formatMessage(t.raw("draftFromActuals.preview.netPlanTotal"), {
            months,
          }),
        fullYearMonths: (count: number) =>
          formatMessage(t.raw("draftFromActuals.preview.fullYearMonths"), {
            count: String(count),
          }),
        loggedMonths: (count: number, categories: number) =>
          formatMessage(t.raw("draftFromActuals.preview.loggedMonths"), {
            count: String(count),
            categories: String(categories),
          }),
        fromActuals: t("draftFromActuals.preview.fromActuals"),
        projected: t("draftFromActuals.preview.projected"),
        plannedIncome: t("draftFromActuals.preview.plannedIncome"),
        plannedSpending: t("draftFromActuals.preview.plannedSpending"),
        linesToWrite: t("draftFromActuals.preview.linesToWrite"),
        coverage: (coverage: string) =>
          formatMessage(t.raw("draftFromActuals.preview.coverage"), {
            coverage,
          }),
        byCategory: t("draftFromActuals.preview.byCategory"),
        linesBadge: (count: number) =>
          formatMessage(t.raw("draftFromActuals.preview.linesBadge"), {
            count: String(count),
          }),
        flowIncome: t("draftFromActuals.preview.flowIncome"),
        flowSpending: t("draftFromActuals.preview.flowSpending"),
        yearSuffix: t("draftFromActuals.preview.yearSuffix"),
        chipActual: (amount: string) =>
          formatMessage(t.raw("draftFromActuals.preview.chipActual"), {
            amount,
          }),
        chipEstimated: (amount: string) =>
          formatMessage(t.raw("draftFromActuals.preview.chipEstimated"), {
            amount,
          }),
      },
    },
  };
}
