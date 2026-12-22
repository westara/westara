"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";

import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { createBudgetRulesCopy } from "@/lib/captain/budget/budget-rules-copy-shared";
import type {
  BudgetRuleRow,
  BudgetRuleSource,
} from "@/lib/captain/budget/budget-rules-shared";
import {
  formatEur,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import { numberFormatLocale } from "@/lib/i18n/config";
import { formatMessage } from "@/lib/i18n/message-format";

/** Two decimals in the captain locale. The copy template already ends with €. */
function formatBandAmount(value: number, formatLocale: string): string {
  return protectNumericDisplay(
    new Intl.NumberFormat(numberFormatLocale(formatLocale), {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value),
  );
}

export function useBudgetAutopilotCopy() {
  const t = useTranslations("budget.autopilot");
  const budgetCopy = useBudgetCopy();
  const formatLocale = useFormatLocale();

  const amountRangeLabel = useCallback(
    (amountMin: number | null, amountMax: number | null): string | null => {
      if (amountMin == null && amountMax == null) return null;
      if (amountMin != null && amountMax != null) {
        if (Math.round(amountMin * 100) === Math.round(amountMax * 100)) {
          return formatMessage(t.raw("amountRange.exact"), {
            amount: formatEur(amountMin, false, formatLocale),
          });
        }
        return formatMessage(t.raw("amountRange.between"), {
          min: formatBandAmount(amountMin, formatLocale),
          max: formatBandAmount(amountMax, formatLocale),
        });
      }
      if (amountMin != null) {
        return formatMessage(t.raw("amountRange.from"), {
          min: formatBandAmount(amountMin, formatLocale),
        });
      }
      return formatMessage(t.raw("amountRange.upTo"), {
        max: formatBandAmount(amountMax ?? 0, formatLocale),
      });
    },
    [formatLocale, t],
  );

  const lastAppliedLabel = useCallback(
    (lastAppliedAt: string | null): string => {
      if (!lastAppliedAt) return t("lastAppliedNever");
      const date = new Date(lastAppliedAt);
      if (Number.isNaN(date.getTime())) return t("lastAppliedNever");
      return date.toLocaleString(formatLocale);
    },
    [formatLocale, t],
  );

  const duplicateWarning = useCallback(
    (duplicates: BudgetRuleRow[]): string | null => {
      if (duplicates.length === 0) return null;
      const first = duplicates[0];
      if (!first) return null;
      const category = budgetCopy.categoryDisplayLabel(first.category);
      if (duplicates.length === 1) {
        return formatMessage(t.raw("toast.duplicateSingle"), {
          payee: first.payeeContains,
          category,
        });
      }
      return formatMessage(t.raw("toast.duplicateMultiple"), {
        count: String(duplicates.length),
      });
    },
    [budgetCopy, t],
  );

  const rulesCopy = useMemo(
    () =>
      createBudgetRulesCopy(
        {
          ruleSummary: t.raw("ruleSummary"),
          ruleSavedDescriptionWithSummary: t.raw(
            "ruleSavedDescriptionWithSummary",
          ),
          mostActiveLine: t.raw("analytics.mostActiveLine"),
          mostActivePayee: t.raw("analytics.mostActivePayee"),
        },
        { categoryDisplayLabel: budgetCopy.categoryDisplayLabel },
      ),
    [budgetCopy.categoryDisplayLabel, t],
  );

  return useMemo(
    () => ({
      intro: t("intro"),
      newEntry: t("newEntry"),
      newEntryShort: t("newEntryShort"),
      newEntryAria: t("newEntryAria"),
      refresh: t("refresh"),
      openBudgetAi: t("openBudgetAi"),
      toolbarActionsAria: t("toolbarActionsAria"),
      toolbarActionsTitle: t("toolbarActionsTitle"),
      listAria: t("listAria"),
      priorityAria: (payee: string) =>
        formatMessage(t.raw("priorityAria"), { payee }),
      dragHandleAria: (payee: string) =>
        formatMessage(t.raw("dragHandleAria"), { payee }),
      moveUpAria: (payee: string) =>
        formatMessage(t.raw("moveUpAria"), { payee }),
      moveDownAria: (payee: string) =>
        formatMessage(t.raw("moveDownAria"), { payee }),
      actionsAria: (payee: string) =>
        formatMessage(t.raw("actionsAria"), { payee }),
      test: t("test"),
      audit: {
        windowLabel: t("audit.windowLabel"),
        colMatches: t("audit.colMatches"),
        colNotApplied: t("audit.colNotApplied"),
        colTaken: t("audit.colTaken"),
        colMatchesTip: t("audit.colMatchesTip"),
        colNotAppliedTip: t("audit.colNotAppliedTip"),
        colTakenTip: t("audit.colTakenTip"),
        takenBy: (list: string) =>
          formatMessage(t.raw("audit.takenBy"), { list }),
        rowAria: (stats: {
          matches: number;
          notApplied: number;
          taken: number;
        }) =>
          formatMessage(t.raw("audit.rowAria"), {
            matches: String(stats.matches),
            notApplied: String(stats.notApplied),
            taken: String(stats.taken),
          }),
        chipNeedsLook: t("audit.chipNeedsLook"),
        chipNoMatches: t("audit.chipNoMatches"),
      },
      menuEdit: t("menuEdit"),
      detail: {
        rowAria: (payee: string) =>
          formatMessage(t.raw("detail.rowAria"), { payee }),
        heading: (payee: string) =>
          formatMessage(t.raw("detail.heading"), { payee }),
        summary: (count: number) =>
          formatMessage(t.raw("detail.summary"), { count: String(count) }),
        summaryCapped: (shown: number) =>
          formatMessage(t.raw("detail.summaryCapped"), {
            shown: String(shown),
          }),
        notAppliedTitle: t("detail.notAppliedTitle"),
        notAppliedHint: (category: string) =>
          formatMessage(t.raw("detail.notAppliedHint"), { category }),
        prioritizedHint: (payee: string, other: string, category: string) =>
          formatMessage(t.raw("detail.prioritizedHint"), {
            payee,
            other,
            category,
          }),
        appliedTitle: t("detail.appliedTitle"),
        appliedHint: (category: string) =>
          formatMessage(t.raw("detail.appliedHint"), { category }),
        takenTitle: t("detail.takenTitle"),
        takenHint: (payee: string) =>
          formatMessage(t.raw("detail.takenHint"), { payee }),
        putAbove: (payee: string) =>
          formatMessage(t.raw("detail.putAbove"), { payee }),
        putAboveAria: (payee: string, other: string) =>
          formatMessage(t.raw("detail.putAboveAria"), { payee, other }),
        showRule: t("detail.showRule"),
        showSorted: t("detail.showSorted"),
        hideSorted: t("detail.hideSorted"),
        noMatches: t("detail.noMatches"),
        editRule: t("detail.editRule"),
        deleteRule: t("detail.deleteRule"),
        builtInCash: t("detail.builtInCash"),
      },
      menuDelete: t("menuDelete"),
      previewTitle: t("previewTitle"),
      previewSectionLabel: t("previewSectionLabel"),
      previewMatchesCount: (count: number) =>
        formatMessage(t.raw("previewMatchesCount"), {
          count: String(count),
        }),
      previewOfTotal: (shown: number, total: number) =>
        formatMessage(t.raw("previewOfTotal"), {
          shown: String(shown),
          total: String(total),
        }),
      previewEmpty: t("previewEmpty"),
      previewSelectAll: t("previewSelectAll"),
      previewSelectNone: t("previewSelectNone"),
      previewCategoryChange: (from: string, to: string) =>
        formatMessage(t.raw("previewCategoryChange"), { from, to }),
      previewOpenBookingAria: (payee: string) =>
        formatMessage(t.raw("previewOpenBookingAria"), { payee }),
      applySelected: (count: number) =>
        formatMessage(t.raw("applySelected"), { count: String(count) }),
      applySelectedZero: t("applySelectedZero"),
      applyAllMatching: t("applyAllMatching"),
      openBulkApplyFromPreview: t("openBulkApplyFromPreview"),
      ruleCardRank: (rank: number) =>
        formatMessage(t.raw("ruleCardRank"), { rank: String(rank) }),
      duplicateExistsTitle: t("duplicateExistsTitle"),
      duplicateExistsDescription: t("duplicateExistsDescription"),
      duplicateExistsOpen: t("duplicateExistsOpen"),
      duplicateExistsAdoptCategory: t("duplicateExistsAdoptCategory"),
      duplicateExistsCancel: t("duplicateExistsCancel"),
      duplicatePill: t("duplicatePill"),
      duplicatePillAria: t("duplicatePillAria"),
      duplicateRemove: t("duplicateRemove"),
      duplicateRemoveConfirmTitle: t("duplicateRemoveConfirmTitle"),
      duplicateRemoveConfirmDescription: (remove: string, keep: string) =>
        formatMessage(t.raw("duplicateRemoveConfirmDescription"), {
          remove,
          keep,
        }),
      duplicateRemoveConfirm: t("duplicateRemoveConfirm"),
      crossFlowInfo: t("crossFlowInfo"),
      crossFlowInfoAria: t("crossFlowInfoAria"),
      checkDuplicates: t("checkDuplicates"),
      checkDuplicatesTitle: t("checkDuplicatesTitle"),
      checkDuplicatesEmpty: t("checkDuplicatesEmpty"),
      checkDuplicatesGroup: (payee: string, category: string) =>
        formatMessage(t.raw("checkDuplicatesGroup"), { payee, category }),
      anyAmount: t("anyAmount"),
      priority: t("priority"),
      lastApplied: t("lastApplied"),
      lastAppliedNever: t("lastAppliedNever"),
      remembered: t("remembered"),
      rememberedTitle: t("rememberedTitle"),
      ruleSummary: rulesCopy.ruleSummary,
      ruleSavedDescriptionWithSummary:
        rulesCopy.ruleSavedDescriptionWithSummary,
      amountRangeLabel,
      lastAppliedLabel,
      duplicateWarning,
      list: {
        searchLabel: t("list.searchLabel"),
        searchPlaceholder: t("list.searchPlaceholder"),
        searchClearAria: t("list.searchClearAria"),
        flowAria: t("list.flowAria"),
        flowAll: t("list.flowAll"),
        flowExpense: t("list.flowExpense"),
        flowIncome: t("list.flowIncome"),
        sortAria: t("list.sortAria"),
        sortLastApplied: t("list.sortLastApplied"),
        sortPayee: t("list.sortPayee"),
        sortCategory: t("list.sortCategory"),
        sortMatches: t("list.sortMatches"),
        sortNotApplied: t("list.sortNotApplied"),
        clearFilters: t("list.clearFilters"),
        emptyFilteredTitle: t("list.emptyFilteredTitle"),
        emptyFilteredDescription: t("list.emptyFilteredDescription"),
        showingCount: (shown: number, total: number) =>
          formatMessage(t.raw("list.showingCount"), {
            shown: String(shown),
            total: String(total),
          }),
        filtersAria: t("list.filtersAria"),
        sortButtonAria: (label: string) =>
          formatMessage(t.raw("list.sortButtonAria"), { label }),
        typeTitle: t("list.typeTitle"),
        categoryTitle: t("list.categoryTitle"),
        categoryAny: t("list.categoryAny"),
        categorySearch: t("list.categorySearch"),
        categoryNoneFound: t("list.categoryNoneFound"),
        categoryBack: t("list.categoryBack"),
        showOnlyTitle: t("list.showOnlyTitle"),
        filtersDone: t("list.filtersDone"),
        chipLabel: (facet: string, value: string) =>
          formatMessage(t.raw("list.chipLabel"), { facet, value }),
        duplicates: t("list.duplicates"),
        unused: t("list.unused"),
        overlapsPatterns: t("list.overlapsPatterns"),
      },
      example: {
        label: t("example.label"),
        sentence: (payee: string, category: string) =>
          formatMessage(t.raw("example.sentence"), { payee, category }),
        dismissAria: t("example.dismissAria"),
      },
      guide: {
        regionAria: t("guide.regionAria"),
        dismissAria: t("guide.dismissAria"),
        prevAria: t("guide.prevAria"),
        nextAria: t("guide.nextAria"),
        dotAria: (slideIndex: number, total: number, title: string) =>
          formatMessage(t.raw("guide.dotAria"), {
            index: String(slideIndex),
            total: String(total),
            title,
          }),
        cta: t("guide.cta"),
        categoriesTitle: t("guide.categoriesTitle"),
        categoriesBody: t("guide.categoriesBody"),
        transfersTitle: t("guide.transfersTitle"),
        transfersBody: t("guide.transfersBody"),
        bookingTitle: t("guide.bookingTitle"),
        bookingBody: (remember: string) =>
          formatMessage(t.raw("guide.bookingBody"), { remember }),
      },
      bulkApply: {
        open: t("bulkApply.open"),
        openAria: t("bulkApply.openAria"),
        title: t("bulkApply.title"),
        subtitle: t("bulkApply.subtitle"),
        rulesStep: t("bulkApply.rulesStep"),
        matchesStep: t("bulkApply.matchesStep"),
        selectAllRules: t("bulkApply.selectAllRules"),
        selectNoneRules: t("bulkApply.selectNoneRules"),
        selectAllMatches: t("bulkApply.selectAllMatches"),
        selectNoneMatches: t("bulkApply.selectNoneMatches"),
        loadingPlan: t("bulkApply.loadingPlan"),
        planEmpty: t("bulkApply.planEmpty"),
        planSummary: (count: number) =>
          formatMessage(t.raw("bulkApply.planSummary"), {
            count: String(count),
          }),
        planSummaryTruncated: (shown: number, total: number) =>
          formatMessage(t.raw("bulkApply.planSummaryTruncated"), {
            shown: String(shown),
            total: String(total),
          }),
        fromTo: (from: string, to: string) =>
          formatMessage(t.raw("bulkApply.fromTo"), { from, to }),
        ruleLabel: (payee: string) =>
          formatMessage(t.raw("bulkApply.ruleLabel"), { payee }),
        cancel: t("bulkApply.cancel"),
        confirm: (count: number) =>
          formatMessage(t.raw("bulkApply.confirm"), { count: String(count) }),
        confirmZero: t("bulkApply.confirmZero"),
        applying: t("bulkApply.applying"),
        loadFailed: t("bulkApply.loadFailed"),
        successOne: t("bulkApply.successOne"),
        successMany: (count: number) =>
          formatMessage(t.raw("bulkApply.successMany"), {
            count: String(count),
          }),
        successNone: t("bulkApply.successNone"),
        viewActuals: t("bulkApply.viewActuals"),
        ruleOpenMatches: (count: number) =>
          formatMessage(t.raw("bulkApply.ruleOpenMatches"), {
            count: String(count),
          }),
        ruleNoOpenMatches: t("bulkApply.ruleNoOpenMatches"),
        seededFromFiltersHint: t("bulkApply.seededFromFiltersHint"),
      },
      analytics: {
        title: t("analytics.title"),
        hint: t("analytics.hint"),
        hintAria: t("analytics.hintAria"),
        autoSortedLabel: t("analytics.autoSortedLabel"),
        autoSortedHint: t("analytics.autoSortedHint"),
        autoSortedEmpty: t("analytics.autoSortedEmpty"),
        linesHandledLabel: t("analytics.linesHandledLabel"),
        linesHandledHint: (total: number) =>
          formatMessage(t.raw("analytics.linesHandledHint"), {
            total: String(total),
          }),
        linesHandledEmpty: t("analytics.linesHandledEmpty"),
        emptyValue: t("analytics.emptyValue"),
        gapLabel: t("analytics.gapLabel"),
        gapHint: (total: number) =>
          formatMessage(t.raw("analytics.gapHint"), {
            total: String(total),
          }),
        gapEmpty: t("analytics.gapEmpty"),
        opportunityTitle: t("analytics.opportunityTitle"),
        opportunityBody: (list: string) =>
          formatMessage(t.raw("analytics.opportunityBody"), { list }),
        opportunityCta: t("analytics.opportunityCta"),
        opportunityCtaAria: t("analytics.opportunityCtaAria"),
        storyLabel: t("analytics.storyLabel"),
        windowCaption: (matched: number, total: number) =>
          formatMessage(t.raw("analytics.windowCaption"), {
            matched: String(matched),
            total: String(total),
          }),
        windowEmpty: t("analytics.windowEmpty"),
        windowEmptyHint: t("analytics.windowEmptyHint"),
        rulesCountLabel: (count: number) =>
          formatMessage(t.raw("analytics.rulesCountLabel"), {
            count: String(count),
          }),
        stripEmptyAction: t("analytics.stripEmptyAction"),
        stripAutoSorted: (pct: number) =>
          formatMessage(t.raw("analytics.stripAutoSorted"), {
            pct: String(pct),
          }),
        stripHandled: (count: number) =>
          formatMessage(t.raw("analytics.stripHandled"), {
            count: String(count),
          }),
        stripOpen: (count: number) =>
          formatMessage(t.raw("analytics.stripOpen"), {
            count: String(count),
          }),
      },
      form: {
        createTitle: t("form.createTitle"),
        editTitle: t("form.editTitle"),
        description: t("form.description"),
        descriptionAria: t("form.descriptionAria"),
        payeeLabel: t("form.payeeLabel"),
        payeePlaceholder: t("form.payeePlaceholder"),
        categoryLabel: t("form.categoryLabel"),
        displayPayeeLabel: t("form.displayPayeeLabel"),
        displayPayeePlaceholder: t("form.displayPayeePlaceholder"),
        displayPayeeHint: (payee: string) =>
          payee
            ? formatMessage(t.raw("form.displayPayeeHintPayee"), { payee })
            : t("form.displayPayeeHint"),
        displayPayeePreview: (before: string, after: string) =>
          formatMessage(t.raw("form.displayPayeePreview"), { before, after }),
        amountRangeToggle: t("form.amountRangeToggle"),
        amountModeLabel: t("form.amountModeLabel"),
        amountModeAny: t("form.amountModeAny"),
        amountModeExact: t("form.amountModeExact"),
        amountModeRange: t("form.amountModeRange"),
        amountModeAnyHint: t("form.amountModeAnyHint"),
        amountModeExactHint: t("form.amountModeExactHint"),
        amountModeRangeHint: t("form.amountModeRangeHint"),
        exactAmount: t("form.exactAmount"),
        minAmount: t("form.minAmount"),
        maxAmount: t("form.maxAmount"),
        anyPlaceholder: t("form.anyPlaceholder"),
        suggestionsAria: t("form.suggestionsAria"),
        matchPreview: (count: number) =>
          formatMessage(t.raw("form.matchPreview"), {
            count: String(count),
          }),
        matchPreviewEmpty: t("form.matchPreviewEmpty"),
        matchPreviewLoading: t("form.matchPreviewLoading"),
        applyPastLabel: (count: number) =>
          formatMessage(t.raw("form.applyPastLabel"), {
            count: String(count),
          }),
        summary: (payee: string, category: string) =>
          formatMessage(t.raw("form.summary"), { payee, category }),
        typeLabel: t("form.typeLabel"),
        previewTitle: t("form.previewTitle"),
        previewMore: (count: number) =>
          formatMessage(t.raw("form.previewMore"), { count: String(count) }),
        moreOptions: t("form.moreOptions"),
        applyPastHint: t("form.applyPastHint"),
        applyPastAtmHint: t("form.applyPastAtmHint"),
        atmTransferHint: (needle: string) =>
          formatMessage(t.raw("form.atmTransferHint"), { needle }),
        atmTransferNamedHint: (needle: string, account: string) =>
          formatMessage(t.raw("form.atmTransferNamedHint"), {
            needle,
            account,
          }),
        atmSpendingHint: (needle: string) =>
          formatMessage(t.raw("form.atmSpendingHint"), { needle }),
        saveCreate: t("form.saveCreate"),
        saveUpdate: t("form.saveUpdate"),
        saving: t("form.saving"),
        sourceLabel: (source: BudgetRuleSource | null | undefined) => {
          if (!source) return null;
          switch (source) {
            case "user":
              return t("form.sourceUser");
            case "starter":
              return t("form.sourceStarter");
            case "ai_ask":
              return t("form.sourceAiAsk");
            case "suggestion":
              return t("form.sourceSuggestion");
            case "import":
              return t("form.sourceImport");
            case "merken":
              return t("form.sourceMerken");
            default:
              return null;
          }
        },
      },
      suggest: {
        open: t("suggest.open"),
        openAria: t("suggest.openAria"),
        postImportCta: (count: number) =>
          formatMessage(t.raw("suggest.postImportCta"), {
            count: String(count),
          }),
        postImportCtaEmpty: t("suggest.postImportCtaEmpty"),
        postImportHint: t("suggest.postImportHint"),
        title: t("suggest.title"),
        subtitle: t("suggest.subtitle"),
        loading: t("suggest.loading"),
        loadFailed: t("suggest.loadFailed"),
        retry: t("suggest.retry"),
        empty: t("suggest.empty"),
        listAria: t("suggest.listAria"),
        flowExpense: t("suggest.flowExpense"),
        flowIncome: t("suggest.flowIncome"),
        sectionExpense: t("suggest.sectionExpense"),
        sectionIncome: t("suggest.sectionIncome"),
        coverageLabel: t("suggest.coverageLabel"),
        coverageProjected: t("suggest.coverageProjected"),
        selectHigh: t("suggest.selectHigh"),
        selectAll: t("suggest.selectAll"),
        selectNone: t("suggest.selectNone"),
        selectRowAria: (payee: string) =>
          formatMessage(t.raw("suggest.selectRowAria"), { payee }),
        confidence: {
          high: t("suggest.confidence.high"),
          medium: t("suggest.confidence.medium"),
          low: t("suggest.confidence.low"),
        },
        actionCreate: t("suggest.actionCreate"),
        actionUpdate: t("suggest.actionUpdate"),
        willMatch: (count: number) =>
          formatMessage(t.raw("suggest.willMatch"), {
            count: String(count),
          }),
        needleLabel: t("suggest.needleLabel"),
        categoryLabel: t("suggest.categoryLabel"),
        amountMinLabel: t("suggest.amountMinLabel"),
        amountMaxLabel: t("suggest.amountMaxLabel"),
        amountAnyPlaceholder: t("suggest.amountAnyPlaceholder"),
        examplesLabel: t("suggest.examplesLabel"),
        grokRefined: t("suggest.grokRefined"),
        grokRefinedHint: t("suggest.grokRefinedHint"),
        cashTitle: t("suggest.cashTitle"),
        cashDetectedTitle: t("suggest.cashDetectedTitle"),
        cashDetectedBody: t("suggest.cashDetectedBody"),
        cashHint: t("suggest.cashHint"),
        cashChoiceLabel: t("suggest.cashChoiceLabel"),
        cashSpending: t("suggest.cashSpending"),
        cashSpendingHint: t("suggest.cashSpendingHint"),
        cashTransfer: t("suggest.cashTransfer"),
        cashTransferHint: t("suggest.cashTransferHint"),
        cashAccountLabel: t("suggest.cashAccountLabel"),
        cashAccountPlaceholder: t("suggest.cashAccountPlaceholder"),
        cashUseExisting: t("suggest.cashUseExisting"),
        cashUseNew: t("suggest.cashUseNew"),
        cashNewAccountLabel: t("suggest.cashNewAccountLabel"),
        cashNewAccountPlaceholder: t("suggest.cashNewAccountPlaceholder"),
        cashNeedAccount: t("suggest.cashNeedAccount"),
        cashAccountsLoading: t("suggest.cashAccountsLoading"),
        applyPastLabel: t("suggest.applyPastLabel"),
        applyPastHint: t("suggest.applyPastHint"),
        cancel: t("suggest.cancel"),
        accept: (count: number) =>
          formatMessage(t.raw("suggest.accept"), {
            count: String(count),
          }),
        acceptZero: t("suggest.acceptZero"),
        acceptFailed: t("suggest.acceptFailed"),
        success: (count: number) =>
          formatMessage(t.raw("suggest.success"), {
            count: String(count),
          }),
        successWithApply: (count: number, applied: number) =>
          formatMessage(t.raw("suggest.successWithApply"), {
            count: String(count),
            applied: String(applied),
          }),
        successNone: t("suggest.successNone"),
      },
      learnOnEdit: {
        title: (payee: string, category: string) =>
          formatMessage(t.raw("learnOnEdit.title"), { payee, category }),
        description: t("learnOnEdit.description"),
        action: t("learnOnEdit.action"),
      },
      saveButton: {
        label: t("saveButton.label"),
        aria: t("saveButton.aria"),
        viewAll: t("saveButton.viewAll"),
        viewRule: t("saveButton.viewRule"),
        viewShort: t("saveButton.viewShort"),
        adjust: t("saveButton.adjust"),
        hint: t("saveButton.hint"),
        patternLabel: t("saveButton.patternLabel"),
        inlineToCategory: (category: string) =>
          formatMessage(t.raw("saveButton.inlineToCategory"), { category }),
        coveringSame: (pattern: string, category: string) =>
          formatMessage(t.raw("saveButton.coveringSame"), {
            pattern,
            category,
          }),
        coveringOther: (pattern: string, category: string) =>
          formatMessage(t.raw("saveButton.coveringOther"), {
            pattern,
            category,
          }),
        commitPair: (pattern: string, category: string) =>
          formatMessage(t.raw("saveButton.commitPair"), { pattern, category }),
        existingRule: (pattern: string, category: string) =>
          formatMessage(t.raw("saveButton.existingRule"), {
            pattern,
            category,
          }),
        similarNew: (category: string, pattern: string) =>
          formatMessage(t.raw("saveButton.similarNew"), { category, pattern }),
        applyScopeLegend: t("saveButton.applyScopeLegend"),
        applyAlsoLegend: t("saveButton.applyAlsoLegend"),
        applyExistingLegend: t("saveButton.applyExistingLegend"),
        applyThisMonth: t("saveButton.applyThisMonth"),
        applyThisYear: t("saveButton.applyThisYear"),
        applyThisBooking: t("saveButton.applyThisBooking"),
        applyThisBookingAria: t("saveButton.applyThisBookingAria"),
        applyThisMonthAria: t("saveButton.applyThisMonthAria"),
        applyThisYearAria: t("saveButton.applyThisYearAria"),
        rememberApplyThisMonthAria: t("saveButton.rememberApplyThisMonthAria"),
        rememberApplyThisYearAria: t("saveButton.rememberApplyThisYearAria"),
      },
      delete: {
        title: t("delete.title"),
        description: (payee: string) =>
          formatMessage(t.raw("delete.description"), { payee }),
        confirm: t("delete.confirm"),
      },
      toast: {
        refreshFailed: t("toast.refreshFailed"),
        refreshed: t("toast.refreshed"),
        deleteFailed: t("toast.deleteFailed"),
        reorderFailed: t("toast.reorderFailed"),
        testFailed: t("toast.testFailed"),
        previewOpenFailed: t("toast.previewOpenFailed"),
        saved: t("toast.saved"),
        updated: t("toast.updated"),
        saveFailed: t("toast.saveFailed"),
        payeeMinLength: t("toast.payeeMinLength"),
        amountRangeRequired: t("toast.amountRangeRequired"),
        amountExactRequired: t("toast.amountExactRequired"),
        amountMinMax: t("toast.amountMinMax"),
        payeeRequired: t("toast.payeeRequired"),
        appliedSaved: t("toast.appliedSaved"),
        applyFailed: t("toast.applyFailed"),
        appliedOne: t("toast.appliedOne"),
        appliedMany: (count: number) =>
          formatMessage(t.raw("toast.appliedMany"), {
            count: String(count),
          }),
        appliedNone: t("toast.appliedNone"),
        undoApplyLabel: t("toast.undoApplyLabel"),
        undoApplyLabelCount: (count: number) =>
          formatMessage(t.raw("toast.undoApplyLabelCount"), {
            count: String(count),
          }),
        starterAddedOne: t("toast.starterAddedOne"),
        starterAddedMany: t.raw("toast.starterAddedMany") as string,
        starterAddedDescription: t("toast.starterAddedDescription"),
        starterAddedAction: t("toast.starterAddedAction"),
      },
      neverAppliedBadge: t("neverAppliedBadge"),
      applyToPast: t("applyToPast"),
      applyingToPast: t("applyingToPast"),
      applyToPastHint: t("applyToPastHint"),
      flowLabel: budgetCopy.flowLabel,
      /** Meta pill on rule cards — lowercase EN; DE nouns stay capitalized. */
      chipFlowLabel: (flow: "income" | "expense") =>
        flow === "income" ? t("chipFlowIncome") : t("chipFlowExpense"),
      chipPortemonnaie: t("chipPortemonnaie"),
      chipDisplayAs: (name: string) =>
        formatMessage(t.raw("chipDisplayAs"), { name }),
      categoryDisplayLabel: budgetCopy.categoryDisplayLabel,
    }),
    [
      amountRangeLabel,
      budgetCopy.categoryDisplayLabel,
      budgetCopy.flowLabel,
      duplicateWarning,
      lastAppliedLabel,
      rulesCopy,
      t,
    ],
  );
}
