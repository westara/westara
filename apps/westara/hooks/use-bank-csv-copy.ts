"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  BANK_CSV_TABLE_FILTERS,
  type BankCsvTableFilter,
  type BankCsvTableFlowFilter,
  bankCsvImpactSkipIsOpenBankingOnly,
} from "@/lib/captain/ai/bank-csv-import-ui-shared";
import { bankFormatLabel } from "@/lib/captain/ai/bank-csv-parsers";
import type { BankCsvReadProblemCode } from "@/lib/captain/ai/bank-csv-read-problem-shared";
import {
  BANK_CSV_MAX_IMPORT_ROWS,
  BANK_CSV_RECOGNISED_BANKS,
  type BankCsvImportRowMark,
  type BankCsvSaveMergeMode,
  type BankCsvSavePlan,
  type BankStatementLeftOut,
  bankCsvRowSkipMessageKey,
  listBankCsvSavePeriods,
} from "@/lib/captain/ai/bank-csv-shared";
import { formatQtyCompact } from "@/lib/captain/core/formatters";
import { formatCashOpeningLogbookNotes } from "@/lib/captain/import/cash-opening-notes-shared";
import { formatCaptainPeriodRange } from "@/lib/captain/toast/captain-result-toast-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export type { BankCsvTableFilter, BankCsvTableFlowFilter };

const MERGE_MODES: BankCsvSaveMergeMode[] = ["add", "replace"];
const TABLE_FILTERS = BANK_CSV_TABLE_FILTERS;

export function useBankCsvCopy() {
  const t = useTranslations("bankCsv");
  const tBalance = useTranslations("accounts.balance");
  const formatLocale = useFormatLocale();

  return useMemo(() => {
    const mergeOptions = MERGE_MODES.map((value) => ({
      value,
      label: t(`merge.${value}`),
    }));

    const tableFilterOptions = TABLE_FILTERS.map((value) => ({
      value,
      label: t(`filters.${value === "expense" ? "spending" : value}`),
    }));

    return {
      importSheet: {
        title: t("importSheet.title"),
        description: t("importSheet.description"),
        close: t("importSheet.close"),
        connectBank: t("importSheet.connectBank"),
      },
      title: t("title"),
      subtitle: t("subtitle"),
      subtitleAria: t("subtitleAria"),
      embeddedTitle: t("embeddedTitle"),
      embeddedHint: t("embeddedHint"),
      embeddedHintAria: t("embeddedHintAria"),
      uploadStepLabel: t("uploadStepLabel"),
      reviewStepLabel: t("reviewStepLabel"),
      saveStepLabel: t("saveStepLabel"),
      insightsToggle: t("insightsToggle"),
      insightsToggleAria: t("insightsToggleAria"),
      insightsSummary: t("insightsSummary"),
      emptyWaiting: t("emptyWaiting"),
      importReady: (count: number) =>
        formatMessage(t.raw("importReady"), { count: String(count) }),
      supportedFormatsLink: t("supportedFormatsLink"),
      supportedFormatsAria: t("supportedFormatsAria"),
      uploadAria: t("uploadAria"),
      dragDropHint: t("dragDropHint"),
      dropzoneTitle: t("dropzoneTitle"),
      dropzoneSubtitle: t("dropzoneSubtitle"),
      dropzoneFormatLine: formatMessage(t.raw("dropzoneFormatLine"), {
        max: formatQtyCompact(BANK_CSV_MAX_IMPORT_ROWS, formatLocale),
      }),
      dropzoneLoading: t("dropzoneLoading"),
      readProblem: {
        problem: (code: BankCsvReadProblemCode) => ({
          title: t(`readProblem.${code}.title`),
          body: t(`readProblem.${code}.body`),
        }),
        chooseOther: t("readProblem.chooseOther"),
        reportTitle: t("readProblem.reportTitle"),
        reportHint: t("readProblem.reportHint"),
        reportBody: (columns: string) =>
          formatMessage(t.raw("readProblem.reportBody"), { columns }),
      },
      fileGuide: {
        title: t("fileGuide.title"),
        hint: t("fileGuide.hint"),
        steps: [
          t("fileGuide.step1"),
          t("fileGuide.step2"),
          t("fileGuide.step3"),
        ],
        banks: formatMessage(t.raw("fileGuide.banks"), {
          banks: BANK_CSV_RECOGNISED_BANKS.map(bankFormatLabel).join(", "),
        }),
        other: t("fileGuide.other"),
      },
      leftOut: (reason: keyof BankStatementLeftOut, count: number) =>
        formatMessage(t.raw(`leftOut.${reason}`), {
          count: formatQtyCompact(count, formatLocale),
        }),
      chooseCsv: t("chooseCsv"),
      sampleCsv: t("sampleCsv"),
      formatGuide: t("formatGuide"),
      totalSpent: t("totalSpent"),
      totalIncome: t("totalIncome"),
      savingsRate: t("savingsRate"),
      topCategory: t("topCategory"),
      duplicates: (count: number) =>
        formatMessage(t.raw("duplicates"), { count: String(count) }),
      flags: (count: number) =>
        formatMessage(t.raw("flags"), { count: String(count) }),
      categoryBreakdownTitle: t("categoryBreakdownTitle"),
      trendTitle: t("trendTitle"),
      categoryWaterfall: t("categoryWaterfall"),
      transactionsCount: (count: number) =>
        formatMessage(t.raw("transactionsCount"), { count: String(count) }),
      filterAria: t("filterAria"),
      table: {
        date: t("table.date"),
        flow: t("table.flow"),
        description: t("table.description"),
        category: t("table.category"),
        categoryAria: t("table.categoryAria"),
        amount: t("table.amount"),
        flags: t("table.flags"),
        flowIn: t("table.flowIn"),
        flowOut: t("table.flowOut"),
        emptyAll: t("table.emptyAll"),
        emptyFiltered: (flow: string) =>
          formatMessage(t.raw("table.emptyFiltered"), { flow }),
        emptyFlagged: t("table.emptyFlagged"),
        flagsFilterAria: t("table.flagsFilterAria"),
        suggestCategory: (category: string) =>
          formatMessage(t.raw("table.suggestCategory"), { category }),
        doubleClickApply: (category: string) =>
          formatMessage(t.raw("table.doubleClickApply"), { category }),
        flagLabel: (flag: string) => {
          if (flag === "duplicate") return t("table.flagLabels.duplicate");
          if (flag === "unusual_amount")
            return t("table.flagLabels.unusual_amount");
          if (flag === "missing_date")
            return t("table.flagLabels.missing_date");
          return flag;
        },
        rowSkipLabel: (
          mark: Exclude<BankCsvImportRowMark, "save">,
          match?: { date: string; amount: string },
        ) => {
          if (match) {
            if (mark === "skip_duplicate") {
              return formatMessage(
                t.raw("table.rowSkip.duplicateMatched"),
                match,
              );
            }
            if (mark === "skip_open_banking") {
              return formatMessage(
                t.raw("table.rowSkip.openBankingMatched"),
                match,
              );
            }
            if (mark === "skip_visible_row") {
              return formatMessage(
                t.raw("table.rowSkip.visibleRowMatched"),
                match,
              );
            }
          }
          return t(`table.rowSkip.${bankCsvRowSkipMessageKey(mark)}`);
        },
      },
      autopilot: {
        applySavedRules: t("autopilot.applySavedRules"),
        applySavedRulesTitle: t("autopilot.applySavedRulesTitle"),
        noRulesYet: t("autopilot.noRulesYet"),
        allMatch: t("autopilot.allMatch"),
        rulesLoadFailed: t("autopilot.rulesLoadFailed"),
        undo: t("autopilot.undo"),
        undoApplied: t("autopilot.undoApplied"),
        linesUpdated: (count: number) =>
          count === 1
            ? t("autopilot.linesUpdatedOne")
            : formatMessage(t.raw("autopilot.linesUpdated"), {
                count: String(count),
              }),
      },
      analysisSource: {
        ready: (format: string, source: "demo" | "grok") =>
          formatMessage(t.raw("analysisSource.ready"), {
            format,
            source:
              source === "grok"
                ? t("analysisSource.grok")
                : t("analysisSource.demo"),
          }),
      },
      camtSource: t("camtSource"),
      camtAdvised: t("camtAdvised"),
      merge: {
        options: mergeOptions,
        aria: t("merge.aria"),
        whenExistsLabel: t("merge.whenExistsLabel"),
        impactLabel: t("merge.impactLabel"),
        impactChecking: t("merge.impactChecking"),
        impactError: t("merge.impactError"),
        impactRetry: t("merge.impactRetry"),
        impactKpiAdd: t("merge.impactKpiAdd"),
        impactKpiSkip: t("merge.impactKpiSkip"),
        impactKpiOpenBanking: t("merge.impactKpiOpenBanking"),
        impactKpiSaved: t("merge.impactKpiSaved"),
        impactKpiRemove: (count: string) =>
          formatMessage(t.raw("merge.impactKpiRemove"), { count }),
        hint: (mode: BankCsvSaveMergeMode) =>
          mode === "replace" ? t("merge.hintReplace") : t("merge.hintAdd"),
        impact: (input: {
          mode: BankCsvSaveMergeMode;
          newCount: number;
          skipped: number;
          aisSkipped?: number;
          removeCount: number;
          total: number;
        }) => {
          const { mode, newCount, skipped, removeCount, total } = input;
          const aisOnly = bankCsvImpactSkipIsOpenBankingOnly(
            skipped,
            input.aisSkipped ?? 0,
          );
          if (total === 0) return t("merge.impactNone");
          if (mode === "replace") {
            if (removeCount > 0 && skipped > 0) {
              return formatMessage(
                t.raw(
                  aisOnly
                    ? "merge.impactReplaceSkipAis"
                    : "merge.impactReplaceSkip",
                ),
                {
                  newCount: String(newCount),
                  skipped: String(skipped),
                  removeCount: String(removeCount),
                },
              );
            }
            if (removeCount > 0) {
              return formatMessage(t.raw("merge.impactReplace"), {
                newCount: String(newCount),
                removeCount: String(removeCount),
              });
            }
            const fileRefresh = Math.max(0, skipped - (input.aisSkipped ?? 0));
            if (
              newCount === 0 &&
              removeCount === 0 &&
              fileRefresh > 0 &&
              !aisOnly
            ) {
              return formatMessage(t.raw("merge.impactReplaceRefresh"), {
                count: String(fileRefresh),
              });
            }
            if (newCount === 0 && skipped > 0) {
              return t(
                aisOnly ? "merge.impactAllDupAis" : "merge.impactAllDup",
              );
            }
            return formatMessage(t.raw("merge.impactReplaceNoRemove"), {
              newCount: String(newCount),
            });
          }
          if (newCount === 0 && skipped > 0) {
            return t(aisOnly ? "merge.impactAllDupAis" : "merge.impactAllDup");
          }
          if (skipped > 0) {
            return formatMessage(
              t.raw(aisOnly ? "merge.impactAddSkipAis" : "merge.impactAddSkip"),
              {
                newCount: String(newCount),
                skipped: String(skipped),
              },
            );
          }
          return formatMessage(t.raw("merge.impactAdd"), {
            newCount: String(newCount),
          });
        },
      },
      truncationBanner: (total: number, kept: number) =>
        formatMessage(t.raw("truncationBanner"), {
          total: String(total),
          kept: String(kept),
        }),
      tablePager: {
        showing: (from: number, to: number, total: number) =>
          formatMessage(t.raw("tablePager.showing"), {
            from: String(from),
            to: String(to),
            total: String(total),
          }),
        prev: t("tablePager.prev"),
        next: t("tablePager.next"),
      },
      dupStatus: {
        transactions: t("dupStatus.transactions"),
        newCount: (count: number) =>
          count === 0
            ? t("dupStatus.zeroNew")
            : formatMessage(t.raw("dupStatus.new"), {
                count: String(count),
              }),
        skipped: (count: number) =>
          formatMessage(t.raw("dupStatus.skipped"), {
            count: String(count),
          }),
        allDuplicates: t("dupStatus.allDuplicates"),
        checking: t("dupStatus.checking"),
      },
      filters: {
        options: tableFilterOptions,
      },
      saveSection: {
        title: t("saveSection.title"),
        saveBalance: tBalance("save"),
        takesBalance: t("saveSection.takesBalance"),
        hint: t("saveSection.hint"),
        hintAria: t("saveSection.hintAria"),
        months: t("saveSection.months"),
        spending: t("saveSection.spending"),
        outflows: (count: number) =>
          formatMessage(t.raw("saveSection.outflows"), {
            count: String(count),
          }),
        transfersSkipped: (count: number) =>
          formatMessage(t.raw("saveSection.transfersSkipped"), {
            count: String(count),
          }),
        transfersSkippedPlural: (count: number) =>
          formatMessage(t.raw("saveSection.transfersSkippedPlural"), {
            count: String(count),
          }),
        income: t("saveSection.income"),
        inflowsReceived: (count: number) =>
          formatMessage(t.raw("saveSection.inflowsReceived"), {
            count: String(count),
          }),
        skipTransfers: t("saveSection.skipTransfers"),
        skipTransfersHint: t("saveSection.skipTransfersHint"),
        transferRows: (count: number) =>
          formatMessage(t.raw("saveSection.transferRows"), {
            count: String(count),
          }),
        accountFileMatch: t("saveSection.accountFileMatch"),
        excludedTransfers: (count: number) =>
          formatMessage(t.raw("saveSection.excludedTransfers"), {
            count: String(count),
          }),
        skippedNoDate: (count: number) =>
          formatMessage(t.raw("saveSection.skippedNoDate"), {
            count: String(count),
          }),
        saveToBudget: t("saveSection.saveToBudget"),
        reviewBeforeSave: t("saveSection.reviewBeforeSave"),
        savedChip: t("saveSection.savedChip"),
        perMonth: t("saveSection.perMonth"),
        applySuggestions: t("saveSection.applySuggestions"),
        applySuggestionsCount: (count: number) =>
          formatMessage(t.raw("saveSection.applySuggestionsCount"), {
            count: String(count),
          }),
        noSuggestionsTitle: t("saveSection.noSuggestionsTitle"),
        scenarioAnalyst: t("saveSection.scenarioAnalyst"),
        applyAutopilot: t("saveSection.applyAutopilot"),
        importLabel: t("saveSection.importLabel"),
        importLabelHint: t("saveSection.importLabelHint"),
        importLabelAria: t("saveSection.importLabelAria"),
        importLabelPlaceholder: (when: string) =>
          formatMessage(t.raw("saveSection.importLabelPlaceholder"), { when }),
        accountLabel: t("saveSection.accountLabel"),
        accountHint: t("saveSection.accountHint"),
        accountAria: t("saveSection.accountAria"),
        accountNone: t("saveSection.accountNone"),
        accountEmpty: t("saveSection.accountEmpty"),
        accountRequired: t("saveSection.accountRequired"),
        accountCreateCta: t("saveSection.accountCreateCta"),
        accountHolenOverlapHint: t("saveSection.accountHolenOverlapHint"),
        accountFileLast4Match: (last4: string) =>
          formatMessage(t.raw("saveSection.accountFileLast4Match"), { last4 }),
        accountFileLast4Mismatch: (last4: string) =>
          formatMessage(t.raw("saveSection.accountFileLast4Mismatch"), {
            last4,
          }),
        accountIbanMismatchRefuse: t("saveSection.accountIbanMismatchRefuse"),
        accountMixedStatementRefuse: t(
          "saveSection.accountMixedStatementRefuse",
        ),
        accountFileLast4Pick: (last4: string) =>
          formatMessage(t.raw("saveSection.accountFileLast4Pick"), { last4 }),
        accountCreateFromFileTitle: (name: string, last4: string) =>
          formatMessage(t.raw("saveSection.accountCreateFromFileTitle"), {
            name,
            last4,
          }),
        accountCreateFromFileTitleNamed: (name: string) =>
          formatMessage(t.raw("saveSection.accountCreateFromFileTitleNamed"), {
            name,
          }),
        accountCreateFromFileHint: t("saveSection.accountCreateFromFileHint"),
        accountUseExisting: t("saveSection.accountUseExisting"),
        accountCreateFromFileInstead: t(
          "saveSection.accountCreateFromFileInstead",
        ),
        fleetCashLabel: t("saveSection.fleetCashLabel"),
        fleetCashHint: t("saveSection.fleetCashHint"),
        fleetCashAria: t("saveSection.fleetCashAria"),
        fleetCashAmount: (amount: string, date: string) =>
          formatMessage(t.raw("saveSection.fleetCashAmount"), {
            amount,
            date,
          }),
        fleetCashWillSet: (amount: string, date: string) =>
          formatMessage(t.raw("saveSection.fleetCashWillSet"), {
            amount,
            date,
          }),
        fleetCashOffHint: t("saveSection.fleetCashOffHint"),
        fleetCashZeroHint: t("saveSection.fleetCashZeroHint"),
        fleetCashGapHint: t("saveSection.fleetCashGapHint"),
        fleetCashUnknownHint: t("saveSection.fleetCashUnknownHint"),
        fleetCashNeedAccount: t("saveSection.fleetCashNeedAccount"),
        fleetCashNeedCashAccount: t("saveSection.fleetCashNeedCashAccount"),
        fleetCashNeedEur: t("saveSection.fleetCashNeedEur"),
        fleetCashNeedClosing: t("saveSection.fleetCashNeedClosing"),
        fleetCashNegativeClosing: t("saveSection.fleetCashNegativeClosing"),
        fleetCashCardAccount: t("saveSection.fleetCashCardAccount"),
        fleetCashCardStatement: t("saveSection.fleetCashCardStatement"),
        fleetCashMultiStatement: t("saveSection.fleetCashMultiStatement"),
        fleetCashCurrencyMismatch: t("saveSection.fleetCashCurrencyMismatch"),
        fleetCashNoStatementDate: t("saveSection.fleetCashNoStatementDate"),
        fleetCashStale: t("saveSection.fleetCashStale"),
        fleetCashUnknownLedger: t("saveSection.fleetCashUnknownLedger"),
        fleetCashStaleConfirm: t("saveSection.fleetCashStaleConfirm"),
        fleetCashCardConfirm: (values: {
          account: string;
          last4: string;
          hasLast4: "yes" | "no";
          amount: string;
          date: string;
        }) => t("saveSection.fleetCashCardConfirm", values),
        fleetCashChange: (current: string, next: string, to: string) =>
          formatMessage(t.raw("saveSection.fleetCashChange"), {
            current,
            next,
            to,
          }),
        // ICU plurals (#360 S3-9): count is a number, never a string.
        softSkipCount: (count: number) =>
          t("saveSection.softSkipCount", { count }),
        linkCount: (count: number) => t("saveSection.linkCount", { count }),
        crossAccountWarning: (count: number, account: string) =>
          t("saveSection.crossAccountWarning", { count, account }),
        crossAccountMeHint: t("saveSection.crossAccountMeHint"),
        fleetCashUnavailableTitle: t("saveSection.fleetCashUnavailableTitle"),
        fleetCashLogbookNotes: (label?: string | null) =>
          formatCashOpeningLogbookNotes({
            baseLabel: t("saveSection.fleetCashLogbookNotesBase"),
            detail: label,
          }),
        optionsToggle: t("saveSection.optionsToggle"),
        optionsToggleAria: t("saveSection.optionsToggleAria"),
        optionsSummaryDefault: t("saveSection.optionsSummaryDefault"),
        optionsSummaryCustom: t("saveSection.optionsSummaryCustom"),
        replaceLabel: t("saveSection.replaceLabel"),
        replaceHint: t("saveSection.replaceHint"),
      },
      formatSavePlanSummary: (plan: BankCsvSavePlan) => {
        const expenseGroups = plan.groups.filter((g) => g.flow === "expense");
        const incomeGroups = plan.groups.filter((g) => g.flow === "income");
        if (expenseGroups.length === 0 && incomeGroups.length === 0) {
          return t("savePlanSummary.nothing");
        }
        const parts: string[] = [];
        if (expenseGroups.length > 0) {
          parts.push(
            formatMessage(t.raw("savePlanSummary.spending"), {
              count: String(expenseGroups.length),
            }),
          );
        }
        if (incomeGroups.length > 0) {
          parts.push(
            formatMessage(t.raw("savePlanSummary.income"), {
              count: String(incomeGroups.length),
            }),
          );
        }
        const lines = formatMessage(t.raw("savePlanSummary.lines"), {
          parts: parts.join(" + "),
        });
        const periods = listBankCsvSavePeriods(plan);
        if (periods.length === 0) return lines;
        const months = formatCaptainPeriodRange(periods, formatLocale);
        if (!months) return lines;
        return formatMessage(t.raw("savePlanSummary.withMonths"), {
          lines,
          months,
        });
      },
      captainsAdvice: t("captainsAdvice"),
      chartSpent: t("chartSpent"),
      chartCumulative: t("chartCumulative"),
      toasts: {
        noTransactionsTitle: t("toasts.noTransactionsTitle"),
        noTransactionsDescription: t("toasts.noTransactionsDescription"),
        brokerActivityFile: t("toasts.brokerActivityFile"),
        supercharged: t("toasts.supercharged"),
        superchargedDescription: t("toasts.superchargedDescription"),
        localCategoriesReady: t("toasts.localCategoriesReady"),
        localCategoriesReadyDescription: t(
          "toasts.localCategoriesReadyDescription",
        ),
        analyzeRateLimited: t("toasts.analyzeRateLimited"),
        analyzeRateLimitedDescription: t(
          "toasts.analyzeRateLimitedDescription",
        ),
        grokPlanHint: t("toasts.grokPlanHint"),
        analysisFailed: t("toasts.analysisFailed"),
        uploadCsv: t("toasts.uploadCsv"),
        suggestionsApplied: t("toasts.suggestionsApplied"),
        nothingToSaveTitle: t("toasts.nothingToSaveTitle"),
        nothingToSaveNoDate: t("toasts.nothingToSaveNoDate"),
        nothingToSaveFilters: t("toasts.nothingToSaveFilters"),
        budgetSavedRefreshed: (count: number) =>
          formatMessage(t.raw("toasts.budgetSavedRefreshed"), {
            count: String(count),
          }),
        budgetSaved: (created: number, skipped: number) =>
          skipped > 0
            ? formatMessage(t.raw("toasts.budgetSavedWithSkipped"), {
                created: String(created),
                skipped: String(skipped),
              })
            : formatMessage(t.raw("toasts.budgetSaved"), {
                created: String(created),
              }),
        budgetSavedDescription: (
          summary: string,
          monthCount: number,
          replaced = 0,
        ) => {
          if (replaced > 0) {
            return monthCount === 1
              ? formatMessage(t.raw("toasts.budgetSavedReplaced"), {
                  summary,
                  monthCount: String(monthCount),
                  replaced: String(replaced),
                })
              : formatMessage(t.raw("toasts.budgetSavedReplacedPlural"), {
                  summary,
                  monthCount: String(monthCount),
                  replaced: String(replaced),
                });
          }
          return monthCount === 1
            ? formatMessage(t.raw("toasts.budgetSavedDescription"), {
                summary,
                monthCount: String(monthCount),
              })
            : formatMessage(t.raw("toasts.budgetSavedDescriptionPlural"), {
                summary,
                monthCount: String(monthCount),
              });
        },
        viewSpend: (label: string) =>
          formatMessage(t.raw("toasts.viewSpend"), { label }),
        saveFailed: t("toasts.saveFailed"),
        accountCreateFailed: t("toasts.accountCreateFailed"),
        accountCreatedSaveFailed: t("toasts.accountCreatedSaveFailed"),
        deeperReady: t("toasts.deeperReady"),
        deeperFailed: t("toasts.deeperFailed"),
        appliedSuggestion: (category: string) =>
          formatMessage(t.raw("toasts.appliedSuggestion"), { category }),
        autopilotApplied: (count: number) =>
          formatMessage(t.raw("toasts.autopilotApplied"), {
            count: String(count),
          }),
        autopilotNoMatches: t("toasts.autopilotNoMatches"),
        fleetCashUpdated: (amount: string) =>
          formatMessage(t.raw("toasts.fleetCashUpdated"), { amount }),
        fleetCashUpdatedAsOf: (amount: string, date: string) =>
          formatMessage(t.raw("toasts.fleetCashUpdatedAsOf"), {
            amount,
            date,
          }),
        fleetCashFailed: t("toasts.fleetCashFailed"),
        fleetCashFailedOnly: t("toasts.fleetCashFailedOnly"),
        fleetCashSkippedFailedRows: t("toasts.fleetCashSkippedFailedRows"),
        fleetCashFailedDescription: (error: string) =>
          formatMessage(t.raw("toasts.fleetCashFailedDescription"), { error }),
        autoStichtagUndoFailed: t("toasts.autoStichtagUndoFailed"),
        viewFleetCash: t("toasts.viewFleetCash"),
      },
      importResult: {
        skippedLabel: (count: number) =>
          t("toasts.resultSkippedLabel", { count }),
        unreadableLabel: (count: number) =>
          t("toasts.resultUnreadableLabel", { count }),
        failedLabel: (count: number) =>
          t("toasts.resultFailedLabel", { count }),
        refreshedLabel: (count: number) =>
          t("toasts.resultRefreshedLabel", { count }),
        expense: t("toasts.resultExpense"),
        income: t("toasts.resultIncome"),
        check: t("toasts.resultCheck"),
        checkOk: t("toasts.resultCheckOk"),
        gapNote: (delta: string) =>
          formatMessage(t.raw("statementCheck.toastGap"), { delta }),
      },
      loading: {
        categorizing: t("loading.categorizing"),
        refiningGrok: t("loading.refiningGrok"),
        unzippingCamt: t("loading.unzippingCamt"),
        parsing: t("loading.parsing"),
        parsingCamtXml: t("loading.parsingCamtXml"),
        parsingIso: t("loading.parsingIso"),
        smartCategorization: t("loading.smartCategorization"),
        readingCsv: t("loading.readingCsv"),
        processingInBrowser: t("loading.processingInBrowser"),
        openingPreview: t("loading.openingPreview"),
      },
      camt: {
        corruptedFile: t("camt.corruptedFile"),
        noTransactionsFallback: t("camt.noTransactionsFallback"),
        tryAnotherFile: t("camt.tryAnotherFile"),
        infoText: t("camt.infoText"),
        infoAria: t("camt.infoAria"),
      },
      summary: {
        transactions: t("summary.transactions"),
        bookings: (count: number) => t("saved.bookings", { count }),
        income: t("summary.income"),
        secureProcessing: t("summary.secureProcessing"),
      },
      statementCheck: {
        label: t("statementCheck.label"),
        balanced: t("statementCheck.balanced"),
        gap: (delta: string) =>
          formatMessage(t.raw("statementCheck.gap"), { delta }),
        gapPlainLine: (period: string, delta: string) =>
          formatMessage(t.raw("statementCheck.gapPlainLine"), {
            period,
            delta,
          }),
        gapHint: t("statementCheck.gapHint"),
        unknownNoBalances: t("statementCheck.unknownNoBalances"),
        unknownPartial: t("statementCheck.unknownPartial"),
        unknownMulti: t("statementCheck.unknownMulti"),
        unknownCurrency: t("statementCheck.unknownCurrency"),
        unknownEmpty: t("statementCheck.unknownEmpty"),
        ariaBalanced: t("statementCheck.ariaBalanced"),
        ariaGap: (delta: string) =>
          formatMessage(t.raw("statementCheck.ariaGap"), { delta }),
        ariaUnknown: t("statementCheck.ariaUnknown"),
        toastBalanced: t("statementCheck.toastBalanced"),
        toastGap: (delta: string) =>
          formatMessage(t.raw("statementCheck.toastGap"), { delta }),
        printedLabel: t("statementCheck.printedLabel"),
        printedOn: (date: string) => t("statementCheck.printedOn", { date }),
        openingLabel: t("statementCheck.openingLabel"),
        closingLabel: t("statementCheck.closingLabel"),
        manualBalancesHint: t("statementCheck.manualBalancesHint"),
      },
      habit: {
        neverImported: t("habit.neverImported"),
        staleDays: (days: number) =>
          formatMessage(t.raw("habit.staleDays"), { days: String(days) }),
        staleGeneric: t("habit.staleGeneric"),
        importCta: t("habit.importCta"),
        dismissAria: t("habit.dismissAria"),
        lastImport: (format: string, when: string) =>
          formatMessage(t.raw("habit.lastImport"), { format, when }),
      },
    };
  }, [formatLocale, t, tBalance]);
}

export type BankCsvCopy = ReturnType<typeof useBankCsvCopy>;
