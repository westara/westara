"use client";

import { useIsSovereignOptional } from "@/hooks/use-no-built-in-ai-source";

/**
 * Parse a statement file and run local categories, then Grok.
 * `/api/analyze-csv` is called once per file, from the parse — not when the
 * account picker changes.
 */

import { useCallback, useEffect, useRef } from "react";

import type { BankCsvCopy } from "@/hooks/use-bank-csv-copy";
import type { BankCsvImportState } from "@/hooks/use-bank-csv-import-state";
import {
  captainFetchErrorFromResult,
  captainFetchJson,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  buildPlanUpgradeRescuePanel,
  planUpgradeRescueFromApiError,
} from "@/lib/billing/plan-upgrade-rescue-shared";
import type { BudgetIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import { BANK_CSV_ANALYZE_CLIENT_TIMEOUT_MS } from "@/lib/captain/ai/ai-task-registry-shared";
import { resolveBankCsvAnalyzeAccountId } from "@/lib/captain/ai/bank-csv-analyze-account-shared";
import { bankCsvAnalyzeKeepsParsedRows } from "@/lib/captain/ai/bank-csv-analyze-http-shared";
import { applyAllBudgetRulesToImportRows } from "@/lib/captain/ai/bank-csv-autopilot-shared";
import {
  findFailedBankStatementBatchFiles,
  mergeBankStatementParses,
  readBankStatementFile,
  selectBankCsvUploadFiles,
} from "@/lib/captain/ai/bank-csv-import-session-shared";
import { bankCsvSaveFiltersReducer } from "@/lib/captain/ai/bank-csv-import-ui-shared";
import type { ParseBankCsvResult } from "@/lib/captain/ai/bank-csv-parsers";
import {
  type BankCsvReadProblem,
  bankCsvReadProblem,
} from "@/lib/captain/ai/bank-csv-read-problem-shared";
import {
  BANK_CSV_MAX_IMPORT_ROWS,
  type BankCsvAnalyzeResult,
  type BankStatementCategorizeSkipReason,
  type BankTransactionPeriod,
  buildBankStatementSummary,
  buildLocalBankCsvAnalysis,
  capBankCsvImportRows,
  clampBankCsvApiTransaction,
  deriveBankCsvAnalysisPeriod,
  mergeBankCsvGrokUpgrade,
  summarizeBankCsvRows,
  withBankCsvSlotMatchText,
} from "@/lib/captain/ai/bank-csv-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { CAPTAIN_TOAST_ID } from "@/lib/captain/toast/captain-toast-shared";
import { logger } from "@/lib/logger";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useBankCsvImportAnalyze(input: {
  state: BankCsvImportState;
  copy: BankCsvCopy;
  toastCaptainError: (title: string, err: unknown) => void;
  customCategoryPalette: string[];
  initialFiles?: File[] | null;
  onOpenScenarios?: () => void;
  onDeeperAnalysisStart?: (period: BankTransactionPeriod) => void;
  onDeeperAnalysis?: (result: BudgetIntelligenceResult) => void;
  onDeeperAnalysisError?: () => void;
}) {
  const sovereign = useIsSovereignOptional();
  const {
    copy,
    toastCaptainError,
    customCategoryPalette,
    initialFiles,
    onOpenScenarios,
    onDeeperAnalysisStart,
    onDeeperAnalysis,
    onDeeperAnalysisError,
  } = input;
  /** Truncation toast only once per analyze pass. */
  const truncationToastedRef = useRef(false);
  const {
    importAccounts,
    rememberedAccountId,
    loadImportRules,
    markCategoriesProtected,
    rowsRef,
    protectedCategoryIdsRef,
    setResult,
    setRows,
    setImportTruncated,
    setSaveFilters,
    setImpactSettled,
    setRuleAppliedRowIds,
    setLastRuleApplySnapshot,
    setRememberedPayees,
    setBudgetRescue,
    setLoading,
    setLoadingMessage,
    setReadProblems,
    setSourceFileName,
    setIsParsingFile,
    setParseSummary,
    setLabelEdited,
    setLabelDraft,
    setAccountEdited,
    setAccountDraft,
    setPreferExistingAccount,
    setManualOpening,
    setManualClosing,
    result,
    rows,
    setDeeperLoading,
  } = input.state;

  const applyAnalyzeResult = useCallback(
    (
      result: BankCsvAnalyzeResult,
      cappedInput: { total: number; truncated: number },
      options?: {
        toastReady?: boolean;
        /** When true, replace rows wholesale (local first paint). */
        resetTableChrome?: boolean;
        toastTruncation?: boolean;
        skipReason?: BankStatementCategorizeSkipReason;
      },
    ) => {
      const cappedResult = capBankCsvImportRows(
        result.rows,
        BANK_CSV_MAX_IMPORT_ROWS,
      );
      const truncatedFromFile = Math.max(
        cappedInput.truncated,
        cappedResult.truncated,
      );
      setResult({
        ...result,
        rows: cappedResult.rows,
      });
      setRows(cappedResult.rows);
      setImportTruncated(
        truncatedFromFile > 0
          ? {
              total: Math.max(cappedInput.total, cappedResult.total),
              kept: cappedResult.rows.length,
            }
          : null,
      );
      if (options?.resetTableChrome !== false) {
        setSaveFilters((s) =>
          bankCsvSaveFiltersReducer(s, { type: "reset_table_chrome" }),
        );
        setImpactSettled({
          key: "",
          analysis: null,
          error: false,
          existing: null,
        });
        setRuleAppliedRowIds(new Set());
        setLastRuleApplySnapshot(null);
        setRememberedPayees(new Set());
      } else {
        // Grok upgrade: refresh impact fingerprint without wiping rule chrome.
        setImpactSettled({
          key: "",
          analysis: null,
          error: false,
          existing: null,
        });
      }
      if (options?.toastReady) {
        // Neutral message — not toast.success — so this never reads as saved.
        const grokFinished = result.source === "grok";
        toast.message(
          grokFinished
            ? copy.toasts.supercharged
            : copy.toasts.localCategoriesReady,
          {
            id: CAPTAIN_TOAST_ID.bankImportUnsaved,
            description: [
              grokFinished
                ? copy.toasts.superchargedDescription
                : copy.toasts.localCategoriesReadyDescription,
              options.skipReason === "plan" ? copy.toasts.grokPlanHint : null,
            ]
              .filter(Boolean)
              .join(" "),
          },
        );
      }
      if (
        options?.toastTruncation !== false &&
        truncatedFromFile > 0 &&
        !truncationToastedRef.current
      ) {
        truncationToastedRef.current = true;
        toast.message(
          copy.truncationBanner(
            Math.max(cappedInput.total, cappedResult.total),
            cappedResult.rows.length,
          ),
        );
      }
    },
    [
      copy,
      setImpactSettled,
      setImportTruncated,
      setLastRuleApplySnapshot,
      setRememberedPayees,
      setResult,
      setRows,
      setRuleAppliedRowIds,
      setSaveFilters,
    ],
  );

  const analyzeFromParsed = useCallback(
    async (
      parsed: {
        format: import("@/lib/captain/ai/bank-csv-parsers").BankCsvFormat;
        transactions: Array<{
          id: string;
          date: string;
          description: string;
          hashDescription?: string;
          amount: number;
          currency: string;
          flow: "expense" | "income";
        }>;
        statement?:
          | import("@/lib/captain/ai/bank-csv-parsers").BankStatementMeta
          | null;
        multiStatement?: boolean;
      },
      deeper = false,
    ) => {
      const cappedInput = capBankCsvImportRows(
        parsed.transactions,
        BANK_CSV_MAX_IMPORT_ROWS,
      );
      const apiRows = cappedInput.rows.map(clampBankCsvApiTransaction);
      const analysisPeriod = deriveBankCsvAnalysisPeriod(apiRows);
      const requestBody = {
        year: analysisPeriod.year,
        month: analysisPeriod.month,
        format: parsed.format,
        transactions: apiRows,
        customCategories: customCategoryPalette,
        deeperAnalysis: deeper,
        // P0: picks the xAI key only (own key only for the uploader's own
        // mine/unassigned account). Only an IBAN/last-4/name match from this
        // file's parse, never the remembered default or picker state;
        // changing the account later does not re-call analyze.
        importAccountId: resolveBankCsvAnalyzeAccountId({
          accounts: importAccounts,
          rememberedId: rememberedAccountId,
          summary: buildBankStatementSummary(
            parsed.format,
            parsed.transactions,
            {
              statement: parsed.statement,
              multiStatement: parsed.multiStatement,
            },
          ),
        }),
      };

      protectedCategoryIdsRef.current = new Set();
      truncationToastedRef.current = false;

      // Local heuristics + saved Autopilot rules, then Grok. Preview matches save.
      const rulesPromise = loadImportRules(false);
      const localPreview = buildLocalBankCsvAnalysis(requestBody);
      // C-1 card: full booking text on the rows (match only), not on Grok.
      const localRows = withBankCsvSlotMatchText(
        localPreview.rows,
        cappedInput.rows,
      );
      const rules = await rulesPromise;
      const stamped = applyAllBudgetRulesToImportRows(localRows, rules);
      if (stamped.changedIds.length > 0) {
        markCategoriesProtected(stamped.changedIds);
      }
      const previewRows = stamped.rows;
      applyAnalyzeResult(
        {
          ...localPreview,
          rows: previewRows,
          ...summarizeBankCsvRows(previewRows),
        },
        cappedInput,
        {
          toastReady: false,
          resetTableChrome: true,
          toastTruncation: true,
        },
      );
      if (stamped.rememberedTokens.length > 0) {
        setRememberedPayees(new Set(stamped.rememberedTokens));
      }
      setLoadingMessage(
        sovereign ? copy.loading.openingPreview : copy.loading.refiningGrok,
      );
      setReadProblems(null);
      setIsParsingFile(false);

      const controller = new AbortController();
      const timeoutId = window.setTimeout(
        () => controller.abort(),
        BANK_CSV_ANALYZE_CLIENT_TIMEOUT_MS,
      );

      const softLocalReady = () => {
        toast.message(copy.toasts.localCategoriesReady, {
          description: copy.toasts.localCategoriesReadyDescription,
        });
      };

      await withBusy(setLoading, async () => {
        try {
          const analyzeResult = await captainFetchResult<{
            result?: BankCsvAnalyzeResult;
            skipReason?: BankStatementCategorizeSkipReason;
          }>("/api/analyze-csv", {
            method: "POST",
            body: JSON.stringify(requestBody),
            signal: controller.signal,
          });
          if (!analyzeResult.ok) {
            const rescue = planUpgradeRescueFromApiError(
              analyzeResult.body ?? {
                error: analyzeResult.error,
                code: analyzeResult.code,
                feature: analyzeResult.feature,
              },
            );
            if (rescue) {
              setBudgetRescue(
                buildPlanUpgradeRescuePanel({ kind: rescue.kind }),
              );
              toast.error(analyzeResult.error || copy.toasts.analysisFailed);
            } else if (
              bankCsvAnalyzeKeepsParsedRows({
                status: analyzeResult.status,
                code: analyzeResult.code,
              })
            ) {
              // Parsed rows already applied. A limit must not block save.
              toast.message(copy.toasts.analyzeRateLimited, {
                description: copy.toasts.analyzeRateLimitedDescription,
              });
              return;
            } else if (analyzeResult.status >= 500) {
              toastCaptainError(
                copy.toasts.analysisFailed,
                captainFetchErrorFromResult(analyzeResult),
              );
            }
            softLocalReady();
            return;
          }
          setBudgetRescue(null);
          const data = analyzeResult.data;
          if (data?.result) {
            // Merge against live rows so in-progress category edits survive.
            // Pure setState: compute merge from rowsRef, then side effects outside.
            const mergedResult = mergeBankCsvGrokUpgrade({
              currentRows: rowsRef.current,
              grokResult: data.result as BankCsvAnalyzeResult,
              protectedIds: protectedCategoryIdsRef.current,
            });
            const restamp = applyAllBudgetRulesToImportRows(
              mergedResult.rows,
              rules,
              { skipIds: protectedCategoryIdsRef.current },
            );
            if (restamp.changedIds.length > 0) {
              markCategoriesProtected(restamp.changedIds);
            }
            const nextRows = restamp.rows;
            applyAnalyzeResult(
              {
                ...mergedResult,
                rows: nextRows,
                ...summarizeBankCsvRows(nextRows),
              },
              cappedInput,
              {
                toastReady: true,
                resetTableChrome: false,
                toastTruncation: false,
                skipReason: data.skipReason,
              },
            );
            if (restamp.rememberedTokens.length > 0) {
              setRememberedPayees(
                (prev) => new Set([...prev, ...restamp.rememberedTokens]),
              );
            }
          } else {
            softLocalReady();
          }
        } catch (err) {
          const aborted =
            (err instanceof DOMException && err.name === "AbortError") ||
            (err instanceof Error && err.name === "AbortError");
          if (!aborted) {
            logger.error("bank_csv.analyze_fetch_failed", { err });
            toastCaptainError(copy.toasts.analysisFailed, err);
          }
          softLocalReady();
        }
        window.clearTimeout(timeoutId);
        setLoadingMessage(null);
        setIsParsingFile(false);
      });
    },
    [
      applyAnalyzeResult,
      copy,
      customCategoryPalette,
      importAccounts,
      loadImportRules,
      markCategoriesProtected,
      protectedCategoryIdsRef,
      rememberedAccountId,
      rowsRef,
      setBudgetRescue,
      setIsParsingFile,
      setLoading,
      setLoadingMessage,
      setReadProblems,
      setRememberedPayees,
      toastCaptainError,
      sovereign,
    ],
  );

  /** The sheet explains the problem in place, so there is no toast on top. */
  function showReadProblems(problems: readonly BankCsvReadProblem[]) {
    setResult(null);
    setRows([]);
    setParseSummary(null);
    setReadProblems(problems);
    setIsParsingFile(false);
    setLoading(false);
    setLoadingMessage(null);
  }

  /** One file or several: merged into one parse, one analyze, one run. */
  async function handleFiles(files: Iterable<File>) {
    const picked = Array.from(files);
    const first = picked[0];
    if (!first) return;
    const batch = selectBankCsvUploadFiles(picked);
    const lead = batch[0];

    setReadProblems(null);
    setParseSummary(null);
    setLabelEdited(false);
    setLabelDraft("");
    setAccountEdited(false);
    setAccountDraft("");
    setPreferExistingAccount(false);
    setManualOpening("");
    setManualClosing("");
    setImportTruncated(null);
    setImpactSettled({ key: "", analysis: null, error: false, existing: null });
    setSaveFilters((s) =>
      bankCsvSaveFiltersReducer(s, { type: "reset_table_chrome" }),
    );
    setRuleAppliedRowIds(new Set());
    setLastRuleApplySnapshot(null);
    setRememberedPayees(new Set());

    if (!lead) {
      setSourceFileName(first.name);
      showReadProblems([bankCsvReadProblem("wrong_type", first.name)]);
      return;
    }
    setSourceFileName(
      batch.length > 1 ? `${lead.name} +${batch.length - 1}` : lead.name,
    );
    void loadImportRules(true);
    setIsParsingFile(true);
    setLoading(true);
    setLoadingMessage(
      batch.length > 1
        ? copy.loading.parsing
        : lead.name.toLowerCase().endsWith(".zip")
          ? copy.loading.unzippingCamt
          : copy.loading.readingCsv,
    );

    const parsedFiles: ParseBankCsvResult[] = [];
    for (const file of batch) {
      const read = await readBankStatementFile(file);
      if (read.problem) {
        showReadProblems([read.problem]);
        return;
      }
      parsedFiles.push(read.parsed);
    }
    const failed = findFailedBankStatementBatchFiles(batch, parsedFiles);
    if (failed.length > 0) {
      showReadProblems(failed);
      return;
    }
    const merged = mergeBankStatementParses(parsedFiles);
    if (merged.transactions.length === 0) {
      showReadProblems([bankCsvReadProblem("no_rows", lead.name)]);
      return;
    }

    setParseSummary(
      buildBankStatementSummary(merged.format, merged.transactions, {
        statement: merged.statement,
        multiStatement: merged.multiStatement,
        leftOut: merged,
        printedBalance: merged.printedBalance,
      }),
    );
    setIsParsingFile(false);
    setLoadingMessage(copy.loading.categorizing);
    try {
      await analyzeFromParsed(merged);
    } catch (err) {
      logger.error("bank_csv.analyze_failed", { err });
      toastCaptainError(copy.toasts.analysisFailed, err);
      setLoading(false);
      setLoadingMessage(null);
    }
  }

  // Import page may open the sheet with a file already chosen.
  // Host remounts this component (`key`) when a new initial file arrives.
  // handleFiles is a local async fn (not useCallback); remount key owns re-seed.
  const initialSeedRef = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: mount-once; remounted via key for new files
  useEffect(() => {
    if (initialSeedRef.current || !initialFiles?.length) return;
    initialSeedRef.current = true;
    void handleFiles(initialFiles);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-once; remounted via key for new files
  }, [initialFiles]);

  async function askDeeperAnalysis() {
    if (!result) return;
    const analysisPeriod = deriveBankCsvAnalysisPeriod(rows);
    if (onDeeperAnalysisStart) {
      onDeeperAnalysisStart(analysisPeriod);
    } else {
      onOpenScenarios?.();
    }
    await withBusy(setDeeperLoading, async () => {
      try {
        const csvSummary = rows
          .slice(0, 40)
          .map((r) => `${r.date},${r.category},${r.amount},${r.description}`)
          .join("\n");
        const data = await captainFetchJson<{
          result?: BudgetIntelligenceResult;
        }>("/api/ai/intelligence/budget", {
          method: "POST",
          body: JSON.stringify({
            year: analysisPeriod.year,
            month: analysisPeriod.month,
            pastedCsv: csvSummary,
            includeScenarios: true,
          }),
        });
        if (data.result) {
          onDeeperAnalysis?.(data.result);
          toast.success(copy.toasts.deeperReady);
        }
      } catch (err) {
        onDeeperAnalysisError?.();
        toastCaptainError(copy.toasts.deeperFailed, err);
      }
    });
  }

  return { handleFiles, askDeeperAnalysis };
}
