"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useImportFileRouter } from "@/hooks/use-import-file-router";
import { useImportJob } from "@/hooks/use-import-job";
import {
  captainFetchErrorFromResult,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { invalidateBridgeSetupProgress } from "@/lib/captain/bridge/setup-progress-query-shared";
import type {
  ImportPersistResult,
  ImportPreview,
  ImportSheetKey,
} from "@/lib/captain/core/types";
import { readImportClipboardText } from "@/lib/captain/import/import-clipboard-shared";
import { transactionImportCommitFocus } from "@/lib/captain/import/import-confirm-focus-shared";
import type { ImportGateReason } from "@/lib/captain/import/import-copy-loader";
import { importFormatErrorKey } from "@/lib/captain/import/import-format-error-shared";
import {
  defaultInstrumentMappingFromProposals,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import {
  type LastImportRecord,
  readLastImport,
  writeLastImport,
} from "@/lib/captain/import/import-last-shared";
import {
  isImportFileTooLarge,
  MAX_IMPORT_LABEL,
} from "@/lib/captain/import/import-limits";
import {
  applySheetSelection,
  canAdvanceFromInspect,
  canCommitImport,
  ensureAccountsForSelection,
  formatImportApiError,
  type ImportWizardStep,
  resolveSelectedSheets,
  shouldSkipImportSheetReview,
} from "@/lib/captain/import/import-preview-shared";
import { importableRowCount } from "@/lib/captain/import/import-row-audit-shared";
import { decodeImportedFileBuffer } from "@/lib/captain/import/import-text-encoding-shared";
import type {
  ImportAccountOption,
  TransactionAccountMapping,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { suggestTransactionAccountMapping } from "@/lib/captain/import/import-transaction-accounts-shared";
import { validateImportFile } from "@/lib/captain/import/import-validation";
import {
  type ImportWizardMode,
  type ImportWizardScope,
  importWizardHrefWithMode,
  importWizardStepReducer,
  prepareImportUploadFile,
} from "@/lib/captain/import/import-wizard-shared";
import type { ImportYearEndAumBundle } from "@/lib/captain/import/import-year-end-aum-shared";
import {
  hasImportableYearEndRows,
  relaxImportGateForYearEnd,
} from "@/lib/captain/import/import-year-end-aum-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import type { CsvColumnMapping } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { parseCsvText } from "@/lib/captain/import/parsers/generic-csv-mapper";
import { postYearEndAumImportCommit } from "@/lib/captain/reports/year-end-aum-import-client";
import type {
  YearEndAumImportConflictPolicy,
  YearEndAumImportResult,
  YearEndAumRowOverride,
  YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import {
  buildPortfolioImportResultModel,
  portfolioImportResultInputFromPersist,
} from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { ONBOARDING_POST_IMPORT_PATH } from "@/lib/onboarding/onboarding-handoff-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { useReportsAccess } from "@/providers/captain-reports-access";

type PreviewResponse = {
  ok?: boolean;
  preview: ImportPreview;
  yearEndAum?: ImportYearEndAumBundle | null;
};
type CommitResponse = { ok?: boolean; jobId: string; preview: ImportPreview };

export type ImportWizardProps = {
  existingAccounts: ImportAccountOption[];
  initialScope?: ImportWizardScope;
  initialMode?: ImportWizardMode;
  fromOnboarding?: boolean;
  /** Server history when this browser has no local last-import record. */
  initialLastImport?: LastImportRecord | null;
};

export function useImportWizard({
  existingAccounts,
  initialScope = "auto",
  initialMode = "portfolio",
  fromOnboarding = false,
  initialLastImport = null,
}: ImportWizardProps) {
  const copy = useImportCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const reportsAllowed = useReportsAccess();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, dispatchStep] = useReducer(importWizardStepReducer, "choose");
  const setStep = useCallback((next: ImportWizardStep) => {
    dispatchStep({ type: "go", step: next });
  }, []);
  const resetStep = useCallback(() => {
    dispatchStep({ type: "reset" });
  }, []);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [persist, setPersist] = useState<ImportPersistResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [ackHoldingsSync, setAckHoldingsSync] = useState(false);
  const [ackWarnings, setAckWarnings] = useState(false);
  /** Forced selection policy from URL; product default is content-driven. */
  const [scopeForce, setScopeForce] = useState<ImportWizardScope>(initialScope);
  const [mode, setMode] = useState<ImportWizardMode>(initialMode);
  const [broker, setBroker] = useState<BrokerPresetId>("auto");
  const [brokerMessage, setBrokerMessage] = useState<string | null>(null);
  const [columnMapping, setColumnMapping] = useState<CsvColumnMapping>({});
  const [csvHeaders, setCsvHeaders] = useState<string[]>([]);
  const [csvSampleRows, setCsvSampleRows] = useState<Record<string, string>[]>(
    [],
  );
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [lastImport, setLastImport] = useState<LastImportRecord | null>(null);
  const [detectedBroker, setDetectedBroker] = useState<BrokerPresetId | null>(
    null,
  );

  const [selectedSheets, setSelectedSheets] = useState<ImportSheetKey[]>([]);
  const [transactionAccountMapping, setTransactionAccountMapping] =
    useState<TransactionAccountMapping>({});
  const [transactionInstrumentMapping, setTransactionInstrumentMapping] =
    useState<TransactionInstrumentMapping>({});
  const [yearEndBundle, setYearEndBundle] =
    useState<ImportYearEndAumBundle | null>(null);
  const [yearEndEnabled, setYearEndEnabled] = useState(false);
  const [yearEndConflictPolicy, setYearEndConflictPolicy] =
    useState<YearEndAumImportConflictPolicy>("update");
  const [yearEndRowOverrides, setYearEndRowOverrides] =
    useState<YearEndAumRowOverrides>({});
  const [yearEndResult, setYearEndResult] =
    useState<YearEndAumImportResult | null>(null);
  const [yearEndCommitting, setYearEndCommitting] = useState(false);
  const [showExportHelp, setShowExportHelp] = useState(false);
  const [showCashBalance, setShowCashBalance] = useState(false);
  // No summary line on this toggle, so the broker choice is visible up front.
  const [showOptions, setShowOptions] = useState(true);

  const scopedPreview = useMemo(
    () =>
      preview && selectedSheets.length > 0
        ? applySheetSelection(preview, selectedSheets)
        : preview,
    [preview, selectedSheets],
  );

  const { data: job } = useImportJob(jobId, step === "importing");
  const handledJobRef = useRef<string | null>(null);

  const cashAccounts = useMemo(
    () =>
      existingAccounts.filter(
        (account) =>
          account.accountType === "bank_cash" ||
          account.accountType === "credit_card",
      ),
    [existingAccounts],
  );

  const syncMode = useCallback(
    (next: ImportWizardMode) => {
      setMode(next);
      // Mode only — selection is content-driven (no scope in the product URL).
      router.replace(importWizardHrefWithMode(next, "auto"), { scroll: false });
    },
    [router],
  );

  useEffect(() => {
    startTransition(() => {
      setScopeForce(initialScope);
      setMode(initialMode);
      setLastImport(readLastImport() ?? initialLastImport);
    });
  }, [initialMode, initialScope, initialLastImport]);

  const commitYearEndImport = useCallback(async () => {
    if (!hasImportableYearEndRows(yearEndBundle) || !yearEndEnabled) {
      return null;
    }

    return withBusy(setYearEndCommitting, async () => {
      const result = await postYearEndAumImportCommit({
        conflictPolicy: yearEndConflictPolicy,
        rows: yearEndBundle.preview.rows,
        rowOverrides: yearEndRowOverrides,
      });
      setYearEndResult(result);
      return result;
    });
  }, [
    yearEndBundle,
    yearEndConflictPolicy,
    yearEndEnabled,
    yearEndRowOverrides,
  ]);

  useEffect(() => {
    if (!job || step !== "importing" || !jobId) return;
    if (handledJobRef.current === jobId) return;

    if (job.status === "completed" && job.persist) {
      handledJobRef.current = jobId;
      const persistResult = job.persist;
      const completedPreview = preview;
      const completedFileName = file?.name;
      const completedBroker = broker;
      const completedDetectedBroker = detectedBroker;
      const focusedNew = transactionImportCommitFocus(
        transactionAccountMapping,
        existingAccounts,
        completedPreview?.rowManifest,
      )?.newCount;
      const importRowCount =
        focusedNew ??
        completedPreview?.transactionDuplicates?.importable ??
        completedPreview?.transactions ??
        persistResult.counts.transactions;

      // Do not cancel on effect re-runs: `handledJobRef` already prevents
      // double completion. Cancelling on dep changes + keeping the ref set
      // would strand the wizard on "importing" with no retry.
      void (async () => {
        let yearEndCounts: {
          imported: number;
          updated: number;
          skipped: number;
        } | null = null;
        if (yearEndEnabled && hasImportableYearEndRows(yearEndBundle)) {
          try {
            const result = await commitYearEndImport();
            if (result) {
              yearEndCounts = {
                imported: result.imported,
                updated: result.updated,
                skipped: result.skipped,
              };
            }
          } catch (err) {
            toast.error(copy.toasts.yearEndFailedTitle, {
              description:
                err instanceof Error
                  ? err.message
                  : copy.toasts.yearEndFailedDescription,
            });
          }
        }

        writeLastImport({
          at: new Date().toISOString(),
          fileName: completedFileName ?? completedPreview?.fileName ?? "import",
          rowCount: importRowCount,
          broker:
            completedBroker === "auto"
              ? (completedDetectedBroker ?? undefined)
              : completedBroker,
        });
        setLastImport(readLastImport());
        showCaptainResultToast(
          buildPortfolioImportResultModel(
            portfolioImportResultInputFromPersist(
              persistResult,
              formatLocale,
              yearEndCounts,
            ),
            copy.portfolioResult,
          ),
        );

        // Success step as fallback if navigation is slow.
        // Day-0 import → Overview (live numbers); otherwise Activity.
        trackUmamiEvent(UMAMI_EVENTS.importComplete, { kind: "file" });
        startTransition(() => {
          setPersist(persistResult);
          setStep("complete");
        });
        invalidateBridgeSetupProgress(queryClient);
        invalidateCaptainBarStats(queryClient);
        router.refresh();
        router.push(fromOnboarding ? ONBOARDING_POST_IMPORT_PATH : "/log");
      })();
      return;
    }

    if (job.status === "failed") {
      handledJobRef.current = jobId;
      startTransition(() => {
        setStep("confirm");
        setJobId(null);
      });
      toast.error(copy.toasts.importFailed, {
        description: job.error ?? copy.toasts.importFailedDescription,
      });
    }
  }, [
    broker,
    commitYearEndImport,
    detectedBroker,
    existingAccounts,
    file,
    fromOnboarding,
    job,
    jobId,
    preview,
    queryClient,
    router,
    step,
    transactionAccountMapping,
    copy,
    formatLocale,
    yearEndBundle,
    yearEndEnabled,
    setStep,
  ]);

  const updateYearEndRowOverride = useCallback(
    (year: number, action: YearEndAumRowOverride) => {
      setYearEndRowOverrides((current) => ({ ...current, [year]: action }));
    },
    [],
  );

  const updateSelectedSheets = useCallback(
    (next: ImportSheetKey[]) => {
      if (!preview) {
        setSelectedSheets(next);
        return;
      }
      const withAccounts = ensureAccountsForSelection(next, preview.sheets);
      setSelectedSheets(withAccounts);
      if (!withAccounts.includes("holdings")) {
        setAckHoldingsSync(false);
      }
    },
    [preview],
  );

  const loadPreview = useCallback(
    async (input: File, mappingOverride?: CsvColumnMapping) => {
      if (!input) return;

      if (isImportFileTooLarge(input.size)) {
        toast.error(copy.toasts.fileTooLarge(MAX_IMPORT_LABEL));
        return;
      }

      await withBusy(setBusy, async () => {
        try {
          const earlyBuffer = await input.arrayBuffer();
          const earlyCheck = validateImportFile(input.name, earlyBuffer);
          if (!earlyCheck.ok) {
            toast.error(copy.validationError(earlyCheck.errorKey));
            return;
          }

          if (input.name.toLowerCase().endsWith(".csv")) {
            const text = decodeImportedFileBuffer(earlyBuffer);
            const table = parseCsvText(text);
            setCsvHeaders(table.headers);
            setCsvSampleRows(table.rows.slice(0, 5));
          } else {
            setCsvHeaders([]);
            setCsvSampleRows([]);
          }

          const prepSource = new File([earlyBuffer], input.name, {
            type: input.type,
            lastModified: input.lastModified,
          });
          // Broker/Verlauf only — bank statements open BankCsvSupercharger, not this path.
          const prep = await prepareImportUploadFile(prepSource, {
            broker,
            columnMapping: mappingOverride ?? columnMapping,
          });
          setFile(prep.file);
          setBrokerMessage(
            prep.notice ? copy.prepNotice(prep.notice, prep.broker) : null,
          );
          if (
            prep.detected &&
            prep.broker !== "other" &&
            prep.broker !== "auto"
          ) {
            setBroker(prep.broker);
            setDetectedBroker(prep.broker);
          }
          const needsManualMapping =
            prep.broker === "other" &&
            !prep.columnMapping &&
            input.name.toLowerCase().endsWith(".csv");
          setShowColumnMapper(needsManualMapping);
          if (prep.columnMapping) {
            setColumnMapping(prep.columnMapping);
          }
          if (prep.converted && prep.notice) {
            toast.message(
              prep.detected
                ? copy.toasts.brokerDetected(copy.brokerLabel(prep.broker))
                : copy.toasts.fileConverted,
              { description: copy.prepNotice(prep.notice, prep.broker) },
            );
          }

          const form = new FormData();
          form.append("file", prep.file);
          form.append("broker", prep.broker === "auto" ? broker : prep.broker);
          const previewResult = await captainFetchResult<PreviewResponse>(
            withHouseholdPersonQuery("/api/import/portfolio?mode=preview"),
            { method: "POST", body: form },
          );
          if (!previewResult.ok) {
            toast.error(
              formatImportApiError(
                previewResult.body ?? { error: previewResult.error },
                copy.toasts.previewFailed,
              ),
            );
            if (previewResult.status >= 500) {
              toastCaptainError(
                copy.toasts.previewFailed,
                captainFetchErrorFromResult(previewResult),
              );
            }
            setPreview(null);
            setFile(null);
            return;
          }
          const data = previewResult.data;
          const selected = resolveSelectedSheets(
            data.preview.sheets,
            scopeForce,
          );
          const scoped = applySheetSelection(data.preview, selected);
          const skipSheetReview = shouldSkipImportSheetReview({
            needsColumnMapping: needsManualMapping,
            sheets: data.preview.sheets,
            blockingCount: scoped.summary.blocking,
            scope: scopeForce,
          });
          setPreview(data.preview);
          setYearEndBundle(data.yearEndAum ?? null);
          setYearEndEnabled(false);
          setYearEndConflictPolicy("update");
          setYearEndRowOverrides({});
          setYearEndResult(null);
          setSelectedSheets(selected);
          setTransactionAccountMapping(
            suggestTransactionAccountMapping(
              data.preview.transactionAccountKeys ?? [],
              existingAccounts,
              data.preview.sourceAccount,
            ),
          );
          setTransactionInstrumentMapping(
            defaultInstrumentMappingFromProposals(
              data.preview.instrumentMapProposals ?? [],
            ),
          );
          setAckHoldingsSync(false);
          setAckWarnings(false);
          setStep(skipSheetReview ? "confirm" : "inspect");
        } catch (err) {
          const formatKey = importFormatErrorKey(err);
          if (formatKey) {
            toast.error(copy.validationError(formatKey));
          } else {
            toastCaptainError(copy.toasts.previewFailed, err);
          }
          setPreview(null);
          setFile(null);
        }
      });
    },
    [
      broker,
      columnMapping,
      copy,
      existingAccounts,
      scopeForce,
      setStep,
      toastCaptainError,
    ],
  );

  const {
    pendingAmbiguousFiles,
    setPendingAmbiguousFiles,
    unsupportedFile,
    setUnsupportedFile,
    receiveImportFiles,
    chooseAmbiguousLane,
    resetFileRouter,
  } = useImportFileRouter({
    mode,
    broker,
    syncMode,
    setStep,
    loadPreview,
    fileTooLargeMessage: copy.toasts.fileTooLarge,
  });

  const reset = useCallback(() => {
    resetFileRouter();
    handledJobRef.current = null;
    resetStep();
    setFile(null);
    setPreview(null);
    setJobId(null);
    setPersist(null);
    setAckHoldingsSync(false);
    setAckWarnings(false);
    setScopeForce(initialScope);
    setMode(initialMode);
    setBroker("auto");
    setBrokerMessage(null);
    setColumnMapping({});
    setCsvHeaders([]);
    setCsvSampleRows([]);
    setShowColumnMapper(false);
    setDetectedBroker(null);
    setLastImport(readLastImport());
    setSelectedSheets([]);
    setTransactionAccountMapping({});
    setTransactionInstrumentMapping({});
    setYearEndBundle(null);
    setYearEndEnabled(false);
    setYearEndConflictPolicy("update");
    setYearEndRowOverrides({});
    setYearEndResult(null);
    setYearEndCommitting(false);
    setShowExportHelp(false);
    setShowCashBalance(false);
    setShowOptions(true);
  }, [initialMode, initialScope, resetFileRouter, resetStep]);

  const pasteFromClipboard = useCallback(async () => {
    if (!navigator.clipboard?.readText) {
      toast.error(copy.toasts.clipboardFailed);
      return;
    }
    const result = await readImportClipboardText(navigator.clipboard);
    if (!result.ok) {
      toast.error(
        result.reason === "empty"
          ? copy.toasts.clipboardEmpty
          : copy.toasts.clipboardFailed,
      );
      return;
    }
    const blob = new Blob([result.text], { type: "text/csv" });
    const pasted = new File([blob], "pasted-table.csv", {
      type: "text/csv",
      lastModified: Date.now(),
    });
    await receiveImportFiles([pasted]);
  }, [copy, receiveImportFiles]);

  const yearEndReady =
    yearEndEnabled && hasImportableYearEndRows(yearEndBundle);

  const startImport = useCallback(async () => {
    if (!file || !preview) return;
    const yearEndReadyNow =
      yearEndEnabled && hasImportableYearEndRows(yearEndBundle);
    const scoped = applySheetSelection(preview, selectedSheets);
    const workbookImportable = importableRowCount(scoped);
    const gate = relaxImportGateForYearEnd(
      canCommitImport(preview, {
        acknowledgeHoldingsSync: ackHoldingsSync,
        acknowledgeWarnings: ackWarnings,
        selectedSheets,
        transactionAccountMapping,
        existingAccounts,
        transactionInstrumentMapping,
        instrumentMapProposals: preview.instrumentMapProposals,
      }),
      yearEndReadyNow,
    );
    if (!gate.ok) {
      toast.error(copy.toasts.cannotImportTitle, {
        description: gate.reason ? copy.gateReason(gate.reason) : undefined,
      });
      return;
    }

    // Year-end only: all selected workbook tabs are duplicates/empty, but
    // year-end AUM still has rows to import (common on a populated ledger).
    if (workbookImportable === 0 && yearEndReadyNow) {
      setStep("importing");
      await withBusy(setBusy, async () => {
        try {
          const result = await commitYearEndImport();
          const yearEndSummary = result
            ? copy.success.yearEndSummary(
                result.imported,
                result.updated,
                result.skipped,
              )
            : null;
          writeLastImport({
            at: new Date().toISOString(),
            fileName: file.name ?? preview.fileName ?? "import",
            rowCount: 0,
            broker: broker === "auto" ? (detectedBroker ?? undefined) : broker,
          });
          setLastImport(readLastImport());
          const yearEnd = result
            ? {
                imported: result.imported,
                updated: result.updated,
                skipped: result.skipped,
              }
            : null;
          showCaptainResultToast(
            buildPortfolioImportResultModel(
              portfolioImportResultInputFromPersist(
                {
                  errors: [],
                  counts: {
                    transactions: 0,
                    transactionsSkipped: 0,
                    holdingsRemoved: 0,
                    holdings: 0,
                    rowsSkippedUnknownAccount: 0,
                    rowsSkippedMissingFx: 0,
                  },
                },
                formatLocale,
                yearEnd,
              ),
              copy.portfolioResult,
            ),
          );
          trackUmamiEvent(UMAMI_EVENTS.importComplete, { kind: "file" });
          startTransition(() => {
            setPersist({
              message: yearEndSummary ?? copy.success.yearEndAum,
              totalAum: 0,
              errors: [],
              counts: {
                accounts: 0,
                holdings: 0,
                holdingsRemoved: 0,
                transactions: 0,
                transactionsSkipped: 0,
                closedPositions: 0,
                dividends: 0,
                budgetEntries: 0,
                aumSnapshots: 0,
                momentumSignals: 0,
                rowsSkippedUnknownAccount: 0,
                rowsSkippedMissingFx: 0,
              },
            });
            setStep("complete");
          });
          router.refresh();
          router.push(
            fromOnboarding
              ? ONBOARDING_POST_IMPORT_PATH
              : reportsAllowed
                ? "/reports/aum"
                : "/fleet",
          );
        } catch (err) {
          setStep("confirm");
          toast.error(copy.toasts.yearEndFailedTitle, {
            description:
              err instanceof Error
                ? err.message
                : copy.toasts.yearEndFailedDescription,
          });
        }
      });
      return;
    }

    setStep("importing");
    await withBusy(setBusy, async () => {
      try {
        const form = new FormData();
        form.append("file", file);
        form.append("selectedSheets", JSON.stringify(selectedSheets));
        form.append(
          "acknowledgeHoldingsSync",
          ackHoldingsSync ? "true" : "false",
        );
        if (
          selectedSheets.includes("transactions") &&
          Object.keys(transactionAccountMapping).length > 0
        ) {
          form.append(
            "transactionAccountMapping",
            JSON.stringify(transactionAccountMapping),
          );
        }
        if (
          selectedSheets.includes("transactions") &&
          Object.keys(transactionInstrumentMapping).length > 0
        ) {
          form.append(
            "transactionInstrumentMapping",
            JSON.stringify(transactionInstrumentMapping),
          );
        }
        form.append("broker", broker);
        const commitResult = await captainFetchResult<CommitResponse>(
          withHouseholdPersonQuery("/api/import/portfolio"),
          { method: "POST", body: form },
        );
        if (!commitResult.ok) {
          setStep("confirm");
          toast.error(
            formatImportApiError(
              commitResult.body ?? { error: commitResult.error },
              copy.toasts.importFailed,
            ),
          );
          if (commitResult.status >= 500) {
            toastCaptainError(
              copy.toasts.importFailed,
              captainFetchErrorFromResult(commitResult),
            );
          }
          return;
        }
        setJobId(commitResult.data.jobId);
      } catch (err) {
        setStep("confirm");
        toastCaptainError(copy.toasts.importFailed, err);
      }
    });
  }, [
    ackHoldingsSync,
    ackWarnings,
    existingAccounts,
    file,
    fromOnboarding,
    preview,
    selectedSheets,
    broker,
    transactionAccountMapping,
    transactionInstrumentMapping,
    copy,
    setStep,
    toastCaptainError,
    yearEndEnabled,
    yearEndBundle,
    commitYearEndImport,
    detectedBroker,
    formatLocale,
    router,
    reportsAllowed,
  ]);

  const inspectGate: { ok: boolean; reason?: ImportGateReason } =
    relaxImportGateForYearEnd(
      preview && selectedSheets.length > 0
        ? canAdvanceFromInspect(preview, selectedSheets)
        : {
            ok: false,
            reason: { key: "selectAtLeastOneTab" as const },
          },
      yearEndReady,
    );

  const commitGate = relaxImportGateForYearEnd(
    preview
      ? canCommitImport(preview, {
          acknowledgeHoldingsSync: ackHoldingsSync,
          acknowledgeWarnings: ackWarnings,
          selectedSheets,
          transactionAccountMapping,
          existingAccounts,
          transactionInstrumentMapping,
          instrumentMapProposals: preview.instrumentMapProposals,
        })
      : { ok: false },
    yearEndReady,
  );

  return {
    copy,
    toastCaptainError,
    router,
    fileInputRef,
    step,
    setStep,
    resetStep,
    file,
    setFile,
    preview,
    setPreview,
    jobId,
    setJobId,
    persist,
    setPersist,
    busy,
    setBusy,
    dragOver,
    setDragOver,
    ackHoldingsSync,
    setAckHoldingsSync,
    ackWarnings,
    setAckWarnings,
    scopeForce,
    setScopeForce,
    mode,
    setMode,
    broker,
    setBroker,
    brokerMessage,
    setBrokerMessage,
    columnMapping,
    setColumnMapping,
    csvHeaders,
    setCsvHeaders,
    csvSampleRows,
    setCsvSampleRows,
    showColumnMapper,
    setShowColumnMapper,
    lastImport,
    setLastImport,
    detectedBroker,
    setDetectedBroker,
    selectedSheets,
    setSelectedSheets,
    transactionAccountMapping,
    setTransactionAccountMapping,
    transactionInstrumentMapping,
    setTransactionInstrumentMapping,
    yearEndBundle,
    setYearEndBundle,
    yearEndEnabled,
    setYearEndEnabled,
    yearEndConflictPolicy,
    setYearEndConflictPolicy,
    yearEndRowOverrides,
    setYearEndRowOverrides,
    yearEndResult,
    setYearEndResult,
    yearEndCommitting,
    setYearEndCommitting,
    showExportHelp,
    setShowExportHelp,
    showCashBalance,
    setShowCashBalance,
    showOptions,
    setShowOptions,
    job,
    existingAccounts,
    fromOnboarding,
    scopedPreview,
    handledJobRef,
    cashAccounts,
    syncMode,
    pendingAmbiguousFiles,
    setPendingAmbiguousFiles,
    unsupportedFile,
    setUnsupportedFile,
    receiveImportFiles,
    chooseAmbiguousLane,
    commitYearEndImport,
    reset,
    updateYearEndRowOverride,
    updateSelectedSheets,
    loadPreview,
    pasteFromClipboard,
    yearEndReady,
    startImport,
    inspectGate,
    commitGate,
  };
}

export type ImportWizardController = ReturnType<typeof useImportWizard>;
