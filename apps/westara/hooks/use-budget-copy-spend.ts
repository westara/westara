import type { useTranslations } from "next-intl";

import type { CategorySummaryFlowFilter } from "@/lib/captain/budget/budget-category-summary-shared";
import { budgetCounterpartColumnLabel } from "@/lib/captain/budget/budget-counterpart-copy-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetTranslator = ReturnType<typeof useTranslations<"budget">>;

type BudgetSpendCopyDeps = {
  t: BudgetTranslator;
};

export function buildBudgetSpendCopy({ t }: BudgetSpendCopyDeps) {
  return {
    spendPage: {
      /** Short KPI titles — period lives in page chrome / filters. */
      kpiIncomeLabel: t("spendPage.kpiIncomeLabel"),
      kpiSpentLabel: t("spendPage.kpiSpentLabel"),
      kpiIncomeLabelYear: t("spendPage.kpiIncomeLabelYear"),
      kpiSpentLabelYear: t("spendPage.kpiSpentLabelYear"),
      kpiIncomeJumpAria: t.has("spendPage.kpiIncomeJumpAria")
        ? t("spendPage.kpiIncomeJumpAria")
        : "Show income in the table",
      kpiSpentJumpAria: t.has("spendPage.kpiSpentJumpAria")
        ? t("spendPage.kpiSpentJumpAria")
        : "Show spending in the table",
      kpiNetLabel: t("spendPage.kpiNetLabel"),
      kpiNetLabelSoFar: t("spendPage.kpiNetLabelSoFar"),
      heroSpentSoFar: t("spendPage.heroSpentSoFar"),
      heroMetaResult: (amount: string) =>
        t("spendPage.heroMetaResult", { amount }),
      monthStripLabel: t("spendPage.monthStripLabel"),
      monthStripKeySpent: t("spendPage.monthStripKeySpent"),
      monthStripKeyPlan: t("spendPage.monthStripKeyPlan"),
      monthStripKeyOver: t("spendPage.monthStripKeyOver"),
      monthStripBarAria: (month: string, amount: string) =>
        t("spendPage.monthStripBarAria", { month, amount }),
      monthStripBarPlanAria: (month: string, amount: string, plan: string) =>
        t("spendPage.monthStripBarPlanAria", { month, amount, plan }),
      heroMetaIncome: (amount: string) =>
        t("spendPage.heroMetaIncome", { amount }),
      heroMetaSpent: (amount: string) =>
        t("spendPage.heroMetaSpent", { amount }),
      heroBookings: (count: number) => t("spendPage.heroBookings", { count }),
      heroLegendCountUnit: (count: number) =>
        t("spendPage.heroLegendCountUnit", { count }),
      heroPlanLabel: t("spendPage.heroPlanLabel"),
      heroPlanDay: (day: number, days: number) =>
        formatMessage(t.raw("spendPage.heroPlanDay"), {
          day: String(day),
          days: String(days),
        }),
      heroPlanToday: (percent: string) =>
        formatMessage(t.raw("spendPage.heroPlanToday"), { percent }),
      heroPlanOfWord: t("spendPage.heroPlanOfWord"),
      heroPlanLeft: (amount: string) => t("spendPage.heroPlanLeft", { amount }),
      heroPlanOver: (amount: string) => t("spendPage.heroPlanOver", { amount }),
      heroPlanAria: (percent: string) =>
        t("spendPage.heroPlanAria", { percent }),
      heroPlanOverAria: (percent: string, amount: string) =>
        t("spendPage.heroPlanOverAria", { percent, amount }),
      heroLegendTitle: t("spendPage.heroLegendTitle"),
      heroLegendRest: (count: number) =>
        t("spendPage.heroLegendRest", { count }),
      heroLegendJumpAria: (category: string, amount: string, share: string) =>
        t("spendPage.heroLegendJumpAria", { category, amount, share }),
      heroLegendJumpOverAria: (
        category: string,
        amount: string,
        share: string,
      ) => t("spendPage.heroLegendJumpOverAria", { category, amount, share }),
      heroLegendTip: (category: string, amount: string, share: string) =>
        t("spendPage.heroLegendTip", { category, amount, share }),
      heroLegendTipPlan: (category: string, amount: string, share: string) =>
        t("spendPage.heroLegendTipPlan", { category, amount, share }),
      heroLegendTipOver: (category: string, amount: string, share: string) =>
        t("spendPage.heroLegendTipOver", { category, amount, share }),
      kpiSavingsLabel: t.has("spendPage.kpiSavingsLabel")
        ? t("spendPage.kpiSavingsLabel")
        : "Savings 90d",
      kpiGravityLabel: t.has("spendPage.kpiGravityLabel")
        ? t("spendPage.kpiGravityLabel")
        : "Top spend",
      kpiIncomeGravityLabel: t.has("spendPage.kpiIncomeGravityLabel")
        ? t("spendPage.kpiIncomeGravityLabel")
        : "Top income",
      kpiGravityJumpAria: (category: string) =>
        formatMessage(
          String(
            t.has("spendPage.kpiGravityJumpAria")
              ? t.raw("spendPage.kpiGravityJumpAria")
              : "Show {category} in bookings",
          ),
          { category },
        ),
      kpiIncomeGravityJumpAria: (category: string) =>
        formatMessage(
          String(
            t.has("spendPage.kpiIncomeGravityJumpAria")
              ? t.raw("spendPage.kpiIncomeGravityJumpAria")
              : "Show {category} in bookings",
          ),
          { category },
        ),
      cashflowTitle: t.has("spendPage.cashflowTitle")
        ? t("spendPage.cashflowTitle")
        : "Household cashflow",
      cashflowHeading: (period: string) =>
        formatMessage(
          String(
            t.has("spendPage.cashflowHeading")
              ? t.raw("spendPage.cashflowHeading")
              : "{title} · {period}",
          ),
          {
            title: t.has("spendPage.cashflowTitle")
              ? t("spendPage.cashflowTitle")
              : "Household cashflow",
            period,
          },
        ),
      spikeTitle: t.has("spendPage.spikeTitle")
        ? t("spendPage.spikeTitle")
        : "This period",
      recurringTitle: t.has("spendPage.recurringTitle")
        ? t("spendPage.recurringTitle")
        : "New recurring",
      need90Days: t.has("spendPage.need90Days")
        ? t("spendPage.need90Days")
        : "Need 90 days of Actuals",
      categorizeFirst: t.has("spendPage.categorizeFirst")
        ? t("spendPage.categorizeFirst")
        : "Categorize first",
      savingsWindow30: (value: string) =>
        formatMessage(
          String(
            t.has("spendPage.savingsHint30")
              ? t.raw("spendPage.savingsHint30")
              : "30d {value}",
          ),
          { value, d30: value },
        ),
      savingsWindow365: (value: string) =>
        formatMessage(
          String(
            t.has("spendPage.savingsHint365")
              ? t.raw("spendPage.savingsHint365")
              : "365d {value}",
          ),
          { value, d365: value },
        ),
      kpiPlanUsedLabel: t("spendPage.kpiPlanUsedLabel"),
      kpiPlannedHint: (amount: string) =>
        formatMessage(t.raw("spendPage.kpiPlannedHint"), { amount }),
      kpiCategoryLinesHint: (count: number) =>
        formatMessage(t.raw("spendPage.kpiCategoryLinesHint"), {
          count: String(count),
        }),
      kpiCategoryLinesHintYear: (count: number) =>
        formatMessage(t.raw("spendPage.kpiCategoryLinesHintYear"), {
          count: String(count),
        }),
      exportCsv: t("spendPage.exportCsv"),
      exportCsvAria: t("spendPage.exportCsvAria"),
      exportPdf: t("spendPage.exportPdf"),
      exportPdfAria: t("spendPage.exportPdfAria"),
      exportPdfPreparing: t("spendPage.exportPdfPreparing"),
      importBankCsv: t("spendPage.importBankCsv"),
      importBankCsvAria: t("spendPage.importBankCsvAria"),
      importButton: t("spendPage.importButton"),
      actionsMenuLabel: t("spendPage.actionsMenuLabel"),
      actionsMenuAria: t("spendPage.actionsMenuAria"),
      manualEntry: t("spendPage.manualEntry"),
      addBooking: t("spendPage.addBooking"),
      addBookingAria: t("spendPage.addBookingAria"),
      clearFilter: t("spendPage.clearFilter"),
      accountFilterLabel: t("spendPage.accountFilterLabel"),
      accountFilterClearAria: t("spendPage.accountFilterClearAria"),
      accountFilterChipAria: (name: string) =>
        formatMessage(t.raw("spendPage.accountFilterChipAria"), { name }),
      transactionsTitle: (month: string) =>
        formatMessage(t.raw("spendPage.transactionsTitle"), { month }),
      transactionsTitleYear: (year: number) =>
        formatMessage(t.raw("spendPage.transactionsTitleYear"), {
          year: String(year),
        }),
      transactionsNoun: t("spendPage.transactionsNoun"),
      transactionsTitleScoped: (scope: string, month: string) =>
        formatMessage(t.raw("spendPage.transactionsTitleScoped"), {
          scope,
          month,
        }),
      transactionsTitleScopedYear: (scope: string, year: number) =>
        formatMessage(t.raw("spendPage.transactionsTitleScopedYear"), {
          scope,
          year: String(year),
        }),
      transactionsYearCapNote: (count: number) =>
        formatMessage(t.raw("spendPage.transactionsYearCapNote"), {
          count: String(count),
        }),
      transactionsLoadMore: t("spendPage.transactionsLoadMore"),
      transactionsLoadMoreLoading: t("spendPage.transactionsLoadMoreLoading"),
      transactionsLoadMoreError: t("spendPage.transactionsLoadMoreError"),
      transactionsImportedCount: (count: number) =>
        formatMessage(t.raw("spendPage.transactionsImportedCount"), {
          count: String(count),
        }),
      transactionsProvenanceBank: (count: number) =>
        formatMessage(t.raw("spendPage.transactionsProvenanceBank"), {
          count: String(count),
        }),
      transactionsProvenanceCsv: (count: number) =>
        formatMessage(t.raw("spendPage.transactionsProvenanceCsv"), {
          count: String(count),
        }),
      transactionsProvenanceOther: (count: number) =>
        formatMessage(t.raw("spendPage.transactionsProvenanceOther"), {
          count: String(count),
        }),
      importKindBank: t("spendPage.importKindBank"),
      importKindCsv: t("spendPage.importKindCsv"),
      importKindFile: t("spendPage.importKindFile"),
      transactionsImportedTitle: t("spendPage.transactionsImportedTitle"),
      transactionsLiveSummary: (count: number, total: string) =>
        formatMessage(t.raw("spendPage.transactionsLiveSummary"), {
          count: String(count),
          total,
        }),
      transactionsLiveSummaryAria: t("spendPage.transactionsLiveSummaryAria"),
      transactionsSearchLabel: t("spendPage.transactionsSearchLabel"),
      transactionsSearchPlaceholder: t(
        "spendPage.transactionsSearchPlaceholder",
      ),
      transactionsSearchClearAria: t("spendPage.transactionsSearchClearAria"),
      transactionsSearchEmptyTitle: t("spendPage.transactionsSearchEmptyTitle"),
      transactionsSearchEmptyDescription: (query: string) =>
        formatMessage(t.raw("spendPage.transactionsSearchEmptyDescription"), {
          query,
        }),
      transactionsSearchEmptyClear: t("spendPage.transactionsSearchEmptyClear"),
      transactionsHint: t("spendPage.transactionsHint"),
      transactionsHintAria: t("spendPage.transactionsHintAria"),
      welcomeDismissAria: t("spendPage.welcomeDismissAria"),
      welcomeAria: t("spendPage.welcomeAria"),
      tableDate: t("spendPage.tableDate"),
      tablePayee: t("spendPage.tablePayee"),
      tablePayer: t("spendPage.tablePayer"),
      tableCounterpart: t("spendPage.tableCounterpart"),
      counterpartColumn: (flow?: CategorySummaryFlowFilter) =>
        budgetCounterpartColumnLabel(flow, {
          payee: t("spendPage.tablePayee"),
          payer: t("spendPage.tablePayer"),
          mixed: t("spendPage.tableCounterpart"),
        }),
      tableCategory: t("spendPage.tableCategory"),
      tableImportNote: t("spendPage.tableImportNote"),
      tableImportNoteHint: t("spendPage.tableImportNoteHint"),
      tableAmount: t("spendPage.tableAmount"),
      tableHelp: t("spendPage.tableHelp"),
      tableSum: t("spendPage.tableSum"),
      tableSumPartial: t("spendPage.tableSumPartial"),
      tableSumExclTransfers: (count: number) =>
        t("spendPage.tableSumExclTransfers", { count }),
      tableSumAria: t("spendPage.tableSumAria"),
      sortResetLabel: (column: string, dir: string) =>
        formatMessage(t.raw("spendPage.sortResetLabel"), { column, dir }),
      sortResetTitle: t("spendPage.sortResetTitle"),
      helpLinkLabel: t("spendPage.helpLinkLabel"),
      helpBankImportAria: t("spendPage.helpBankImportAria"),
      helpInboxAria: t("spendPage.helpInboxAria"),
      helpReconcileAria: t("spendPage.helpReconcileAria"),
      helpSplitAria: t("spendPage.helpSplitAria"),
      reviewDuplicates: t("spendPage.reviewDuplicates"),
      reviewReceipt: t("spendPage.reviewReceipt"),
      reviewOrphans: t("spendPage.reviewOrphans"),
      duplicatesWhisper: (count: number) =>
        count === 1
          ? t("spendPage.duplicatesWhisperOne")
          : formatMessage(t.raw("spendPage.duplicatesWhisper"), {
              count: String(count),
            }),
    },
    periodFilters: {
      periodAria: (month: string, year: number) =>
        formatMessage(t.raw("periodFilters.periodAria"), {
          month,
          year: String(year),
        }),
      periodAriaYearAll: (year: number) =>
        formatMessage(t.raw("periodFilters.periodAriaYearAll"), {
          year: String(year),
        }),
      yearLabel: t("periodFilters.yearLabel"),
      monthLabel: t("periodFilters.monthLabel"),
      monthAll: t("periodFilters.monthAll"),
      monthAllLong: t("periodFilters.monthAllLong"),
      yearAllLabel: (year: number) =>
        formatMessage(t.raw("periodFilters.yearAllLabel"), {
          year: String(year),
        }),
      pinnedAria: t("periodFilters.pinnedAria"),
      previousMonth: t("periodFilters.previousMonth"),
      nextMonth: t("periodFilters.nextMonth"),
      previousYear: t("periodFilters.previousYear"),
      nextYear: t("periodFilters.nextYear"),
      changePeriod: (period: string) =>
        formatMessage(t.raw("periodFilters.changePeriod"), { period }),
      clearFilter: (label: string) =>
        formatMessage(t.raw("periodFilters.clearFilter"), { label }),
      jumpCategories: t("periodFilters.jumpCategories"),
      jumpBookings: t("periodFilters.jumpBookings"),
    },
    trendChart: {
      title: (year: number) =>
        formatMessage(t.raw("trendChart.title"), { year: String(year) }),
      subtitle: t("trendChart.subtitle"),
      subtitleActual: t("trendChart.subtitleActual"),
      subtitleNet: t("trendChart.subtitleNet"),
      subtitleNetPlan: t("trendChart.subtitleNetPlan"),
      legendAria: t("trendChart.legendAria"),
      spendingPlanned: t("trendChart.spendingPlanned"),
      spendingActual: t("trendChart.spendingActual"),
      spendingLegend: t("trendChart.spendingLegend"),
      incomePlanned: t("trendChart.incomePlanned"),
      incomeActual: t("trendChart.incomeActual"),
      incomeLegend: t("trendChart.incomeLegend"),
      netPlanned: t("trendChart.netPlanned"),
      netActual: t("trendChart.netActual"),
      netLegend: t("trendChart.netLegend"),
      empty: t("trendChart.empty"),
      footnote: (month: string) =>
        formatMessage(t.raw("trendChart.footnote"), { month }),
      footnoteBars: (month: string) =>
        formatMessage(t.raw("trendChart.footnoteBars"), { month }),
      shapeAria: t("trendChart.shapeAria"),
      shapeLines: t("trendChart.shapeLines"),
      shapeBars: t("trendChart.shapeBars"),
      planLabel: t("trendChart.planLabel"),
      planTitle: t("trendChart.planTitle"),
    },
    recentActivityTable: {
      listAria: t("recentActivityTable.listAria"),
      period: t("recentActivityTable.period"),
      category: t("recentActivityTable.category"),
      planned: t("recentActivityTable.planned"),
      actual: t("recentActivityTable.actual"),
      actualAuto: t("recentActivityTable.actualAuto"),
      actualAutoHint: t("recentActivityTable.actualAutoHint"),
      variance: t("recentActivityTable.variance"),
      editAria: (category: string, period: string) =>
        formatMessage(t.raw("recentActivityTable.editAria"), {
          category,
          period,
        }),
    },
  };
}
