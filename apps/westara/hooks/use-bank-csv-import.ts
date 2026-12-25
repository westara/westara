"use client";

/**
 * Kontoauszug → Istwerte orchestrator. Not the broker/logbook wizard.
 *
 * Parse/analyze (file → rows), review (filters, rules), and commit
 * (save, fleet cash) live in sibling hooks. Do not add a new bank format here.
 */

import { useSession } from "next-auth/react";
import { useMemo } from "react";

import { useBankCsvCopy } from "@/hooks/use-bank-csv-copy";
import { useBankCsvImportAccount } from "@/hooks/use-bank-csv-import-account";
import { useBankCsvImportAnalyze } from "@/hooks/use-bank-csv-import-analyze";
import { useBankCsvImportReview } from "@/hooks/use-bank-csv-import-review";
import { useBankCsvImportSave } from "@/hooks/use-bank-csv-import-save";
import { useBankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import { useBankCsvStaleCashConfirm } from "@/hooks/use-bank-csv-stale-cash-confirm";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useBudgetPlatformOverrides } from "@/hooks/use-budget-platform-overrides";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import type { BudgetIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import type { BankTransactionPeriod } from "@/lib/captain/ai/bank-csv-shared";
import type { BankImportModalSaveChrome } from "@/lib/captain/budget/budget-bank-import-shared";
import { inputNumberFormatLocale } from "@/lib/i18n/config";
import { useCaptainContracts } from "@/providers/captain-contracts-provider";

/** Manual balance inputs accept European separators in every UI language. */
export function bankBalancePlaceholder(formatLocale: string): string {
  return new Intl.NumberFormat(inputNumberFormatLocale(formatLocale), {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(0);
}

export type UseBankCsvImportOptions = {
  onOpenScenarios?: () => void;
  onDeeperAnalysisStart?: (period: BankTransactionPeriod) => void;
  onDeeperAnalysis?: (result: BudgetIntelligenceResult) => void;
  onDeeperAnalysisError?: () => void;
  onImportSuccess?: () => void;
  /** Suggestions are waiting: the page under the sheet shows them. */
  onContractsFound?: () => void;
  inModal?: boolean;
  onModalSaveChromeChange?: (chrome: BankImportModalSaveChrome | null) => void;
  initialFiles?: File[] | null;
};

export function useBankCsvImport({
  onOpenScenarios,
  onDeeperAnalysisStart,
  onDeeperAnalysis,
  onDeeperAnalysisError,
  onImportSuccess,
  onContractsFound,
  inModal = false,
  onModalSaveChromeChange,
  initialFiles = null,
}: UseBankCsvImportOptions) {
  const copy = useBankCsvCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const isMobile = useIsMobile();
  const balancePlaceholder = useMemo(
    () => bankBalancePlaceholder(formatLocale),
    [formatLocale],
  );
  const { contractsEnabled } = useCaptainContracts();
  const autopilotCopy = useBudgetAutopilotCopy();
  const { categoryLabel } = useBudgetCopy();
  const {
    categories: customCategories,
    palette: customCategoryPalette,
    persistNewCategories,
  } = useBudgetCustomCategories();
  const { overrides: platformOverrides } = useBudgetPlatformOverrides();

  const state = useBankCsvImportState({
    initialLoading: Boolean(initialFiles?.length),
    initialFileName: initialFiles?.length
      ? initialFiles.length > 1
        ? `${initialFiles[0]?.name ?? ""} +${initialFiles.length - 1}`
        : (initialFiles[0]?.name ?? null)
      : null,
  });
  const account = useBankCsvImportAccount({ state, copy, formatLocale });
  const review = useBankCsvImportReview({
    state,
    copy,
    categoryLabel,
    platformOverrides,
    customCategories,
  });
  const analyze = useBankCsvImportAnalyze({
    state,
    copy,
    toastCaptainError,
    customCategoryPalette,
    initialFiles,
    onOpenScenarios,
    onDeeperAnalysisStart,
    onDeeperAnalysis,
    onDeeperAnalysisError,
  });
  const staleCashConfirm = useBankCsvStaleCashConfirm();
  // Session already on the client (SessionProvider); no new query (S3-10).
  const { data: session } = useSession();
  const commit = useBankCsvImportSave({
    state,
    account,
    review,
    copy,
    formatLocale,
    toastCaptainError,
    persistNewCategories,
    inModal,
    onImportSuccess,
    onModalSaveChromeChange,
    confirmStaleCash: staleCashConfirm.request,
    viewerUserId: session?.user?.id ?? null,
    contractsEnabled,
    onContractsFound,
  });

  return {
    copy,
    autopilotCopy,
    formatLocale,
    isMobile,
    categoryLabel,
    inModal,
    fileRef: state.fileRef,
    openFilePicker: () => state.fileRef.current?.click(),
    budgetRescue: state.budgetRescue,
    setBudgetRescue: state.setBudgetRescue,
    lastImportLabel: account.lastImportLabel,
    dragOver: state.dragOver,
    setDragOver: state.setDragOver,
    loading: state.loading,
    applying: state.applying,
    deeperLoading: state.deeperLoading,
    result: state.result,
    rows: state.rows,
    parseSummary: state.parseSummary,
    readProblems: state.readProblems,
    sourceFileName: state.sourceFileName,
    isParsingFile: state.isParsingFile,
    loadingMessage: state.loadingMessage,
    savedImport: state.savedImport,
    setSavedImport: state.setSavedImport,
    importTruncated: state.importTruncated,
    handleFiles: analyze.handleFiles,
    updateRowCategory: review.updateRowCategory,
    applySuggestionForRow: review.applySuggestionForRow,
    applySuggestions: review.applySuggestions,
    applyRuleToImportRows: review.applyRuleToImportRows,
    undoLastRuleApplies: review.undoLastRuleApplies,
    ruleAppliedRowIds: state.ruleAppliedRowIds,
    lastRuleApplySnapshot: state.lastRuleApplySnapshot,
    rememberedPayees: state.rememberedPayees,
    effectiveIntegrity: account.effectiveIntegrity,
    manualOpening: state.manualOpening,
    setManualOpening: state.setManualOpening,
    manualClosing: state.manualClosing,
    setManualClosing: state.setManualClosing,
    balancePlaceholder,
    fleetCashEligibility: commit.fleetCashEligibility,
    updateFleetCash: commit.updateFleetCash,
    printedBalance: commit.printedBalance,
    takesPrintedBalance: commit.takesPrintedBalance,
    fleetCashChange: commit.fleetCashChange,
    crossAccountWarning: commit.crossAccountWarning,
    setFleetCashEdited: state.setFleetCashEdited,
    setFleetCashDraft: state.setFleetCashDraft,
    importLabel: account.importLabel,
    importLabelPlaceholder: account.importLabelPlaceholder,
    setLabelEdited: state.setLabelEdited,
    setLabelDraft: state.setLabelDraft,
    importAccountId: account.importAccountId,
    bankImportAccountOptions: account.bankImportAccountOptions,
    accountMatchFromFile: account.accountMatchFromFile,
    fileAccountHint: account.fileAccountHint,
    creatingFromFile: account.creatingFromFile,
    createFromFileDraft: account.createFromFileDraft,
    preferExistingAccount: state.preferExistingAccount,
    setPreferExistingAccount: state.setPreferExistingAccount,
    setAccountEdited: state.setAccountEdited,
    setAccountDraft: state.setAccountDraft,
    saveFilters: review.saveFilters,
    mergeMode: review.mergeMode,
    includeExpenses: review.includeExpenses,
    includeIncome: review.includeIncome,
    excludeAccountTransfers: review.excludeAccountTransfers,
    saveOptionsOpen: review.saveOptionsOpen,
    insightsOpen: review.insightsOpen,
    tableFilter: review.tableFilter,
    tablePage: review.tablePage,
    setMergeMode: review.setMergeMode,
    setIncludeExpenses: review.setIncludeExpenses,
    setIncludeIncome: review.setIncludeIncome,
    setExcludeAccountTransfers: review.setExcludeAccountTransfers,
    setSaveOptionsOpen: review.setSaveOptionsOpen,
    setInsightsOpen: review.setInsightsOpen,
    setTableFilter: review.setTableFilter,
    setTablePage: review.setTablePage,
    tableFilterOptions: review.tableFilterOptions,
    expenseRowCount: review.expenseRowCount,
    incomeRowCount: review.incomeRowCount,
    transferRowCount: review.transferRowCount,
    savePlan: review.savePlan,
    savePlanSummary: review.savePlanSummary,
    suggestionCount: review.suggestionCount,
    visibleRows: review.visibleRows,
    tablePageCount: review.tablePageCount,
    safeTablePage: review.safeTablePage,
    pagedRows: review.pagedRows,
    pieData: review.pieData,
    waterfallData: review.waterfallData,
    chartConfig: review.chartConfig,
    impactError: commit.impactError,
    isAnalyzingDups: commit.isAnalyzingDups,
    activeDupAnalysis: commit.activeDupAnalysis,
    importRowMarks: commit.importRowMarks,
    importRowSkipMatches: commit.importRowSkipMatches,
    effectiveMergeMode: commit.effectiveMergeMode,
    saveWouldChangeNothing: commit.saveWouldChangeNothing,
    saveDisabled: commit.saveDisabled,
    ibanGate: commit.ibanGate,
    saveIsFleetCashOnly: commit.saveIsFleetCashOnly,
    primarySaveLabel: commit.primarySaveLabel,
    saveToBudget: commit.saveToBudget,
    staleCashConfirm,
    askDeeperAnalysis: analyze.askDeeperAnalysis,
    setImpactRetryToken: state.setImpactRetryToken,
    onOpenScenarios,
    onDeeperAnalysisStart,
    onDeeperAnalysis,
    categoriesForRow: review.categoriesForRow,
  };
}

export type BankCsvImportController = ReturnType<typeof useBankCsvImport>;
/** Controller without the file input ref — safe to pass into child UI. */
export type BankCsvImportView = Omit<BankCsvImportController, "fileRef">;
