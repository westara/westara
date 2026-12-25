"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import {
  startTransition,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainImportDropzone } from "@/components/captain/import/captain-import-dropzone";
import { ImportConfirmPanel } from "@/components/captain/import/import-confirm-panel";
import { ImportLaneOffer } from "@/components/captain/import/import-lane-offer";
import { ImportProgressPanel } from "@/components/captain/import/import-progress-panel";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useImportJob } from "@/hooks/use-import-job";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  captainFetchErrorFromResult,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { invalidateBridgeSetupProgress } from "@/lib/captain/bridge/setup-progress-query-shared";
import { isCaptainBankQuickImportPath } from "@/lib/captain/budget/budget-bank-import-shared";
import type { ImportPreview, ImportSheetKey } from "@/lib/captain/core/types";
import { transactionImportCommitFocus } from "@/lib/captain/import/import-confirm-focus-shared";
import { importFormatErrorKey } from "@/lib/captain/import/import-format-error-shared";
import {
  defaultInstrumentMappingFromProposals,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import { detectImportFileLaneFromFile } from "@/lib/captain/import/import-lane-sniff-shared";
import { writeLastImport } from "@/lib/captain/import/import-last-shared";
import {
  isImportFileTooLarge,
  MAX_IMPORT_LABEL,
} from "@/lib/captain/import/import-limits";
import {
  applySheetSelection,
  canCommitImport,
  formatImportApiError,
  IMPORT_ACCEPT_EXTENSIONS,
  LOGBOOK_PRIMARY_SHEET_KEYS,
} from "@/lib/captain/import/import-preview-shared";
import {
  type ImportAccountOption,
  importAccountOptionLabel,
  suggestTransactionAccountMapping,
  type TransactionAccountMapping,
  toImportAccountOption,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { prepareImportUploadFile } from "@/lib/captain/import/import-wizard-shared";
import type { BrokerPresetId } from "@/lib/captain/import/parsers/broker-presets-shared";
import {
  CAPTAIN_OPEN_QUICK_IMPORT_EVENT,
  isQuickImportShortcut,
  openBankStatementImport,
  QUICK_IMPORT_HELP_HREF,
  quickImportSurfaceFromEvent,
} from "@/lib/captain/import/quick-import-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import {
  buildPortfolioImportResultModel,
  portfolioImportResultInputFromPersist,
} from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type QuickImportStep = "idle" | "confirm" | "importing";

type PreviewResponse = {
  ok?: boolean;
  preview: ImportPreview;
};

type CommitResponse = { ok?: boolean; jobId: string; preview: ImportPreview };

const BTN_GOLD = `${LOGBOOK_FORM_BTN_GOLD} captain-focus-ring captain-touch h-11 min-h-11 w-full gap-2 px-4 font-cta sm:h-10 sm:min-h-10`;
const BTN_OUTLINE = `${LOGBOOK_FORM_BTN_OUTLINE} captain-focus-ring captain-touch h-11 min-h-11 w-full px-4 sm:h-10 sm:min-h-10`;

function sheetsForLogbook(preview: ImportPreview): ImportSheetKey[] {
  const available = new Set(
    preview.sheets
      .filter((sheet) =>
        LOGBOOK_PRIMARY_SHEET_KEYS.includes(sheet.key as ImportSheetKey),
      )
      .map((sheet) => sheet.key as ImportSheetKey),
  );
  return LOGBOOK_PRIMARY_SHEET_KEYS.filter((key) => available.has(key));
}

async function fetchImportAccounts(): Promise<ImportAccountOption[]> {
  try {
    const accounts = await fetchAccountsSettingsClient();
    return accounts.map((account) => toImportAccountOption(account));
  } catch {
    return [];
  }
}

function sheetSubtitle(
  fileName: string | undefined,
  brokerMessage: string | null,
  fallback: string,
): string {
  const name = fileName?.trim() || fallback;
  if (brokerMessage?.trim()) return `${name} · ${brokerMessage.trim()}`;
  return name;
}

export function QuickImportSheet() {
  const copy = useImportCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const isMobile = useIsMobile();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const handledJobRef = useRef<string | null>(null);

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<QuickImportStep>("idle");
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [broker, setBroker] = useState<BrokerPresetId>("auto");
  const [brokerMessage, setBrokerMessage] = useState<string | null>(null);
  const [existingAccounts, setExistingAccounts] = useState<
    ImportAccountOption[]
  >([]);
  const [selectedSheets, setSelectedSheets] = useState<ImportSheetKey[]>([]);
  const [transactionAccountMapping, setTransactionAccountMapping] =
    useState<TransactionAccountMapping>({});
  const [transactionInstrumentMapping, setTransactionInstrumentMapping] =
    useState<TransactionInstrumentMapping>({});
  const [ackHoldingsSync, setAckHoldingsSync] = useState(false);
  const [ackWarnings, setAckWarnings] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [bankOffer, setBankOffer] = useState<File | null>(null);

  const scopedPreview =
    preview && selectedSheets.length > 0
      ? applySheetSelection(preview, selectedSheets)
      : preview;

  const { data: job } = useImportJob(jobId, step === "importing");

  const reset = useCallback(() => {
    handledJobRef.current = null;
    setStep("idle");
    setBusy(false);
    setDragOver(false);
    setFile(null);
    setPreview(null);
    setBroker("auto");
    setBrokerMessage(null);
    setSelectedSheets([]);
    setTransactionAccountMapping({});
    setTransactionInstrumentMapping({});
    setAckHoldingsSync(false);
    setAckWarnings(false);
    setJobId(null);
    setBankOffer(null);
  }, []);

  const handleOpenChange = useCallback(
    (next: boolean) => {
      setOpen(next);
      if (!next) reset();
    },
    [reset],
  );

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const openSheet = useCallback(() => {
    setOpen(true);
  }, []);

  useEffect(() => {
    const onOpen = (event: Event) => {
      if (quickImportSurfaceFromEvent(event) === "sheet") {
        openSheet();
        return;
      }
      openFilePicker();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isQuickImportShortcut(event)) return;
      const target = event.target;
      if (
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement
      ) {
        return;
      }
      event.preventDefault();
      if (isCaptainBankQuickImportPath(pathname)) {
        openBankStatementImport();
        return;
      }
      openFilePicker();
    };

    window.addEventListener(CAPTAIN_OPEN_QUICK_IMPORT_EVENT, onOpen);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener(CAPTAIN_OPEN_QUICK_IMPORT_EVENT, onOpen);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [openFilePicker, openSheet, pathname]);

  const loadPreview = useCallback(
    async (input: File) => {
      if (!input) return;

      if (isImportFileTooLarge(input.size)) {
        toast.error(copy.toasts.fileTooLarge(MAX_IMPORT_LABEL));
        return;
      }

      const lane = await detectImportFileLaneFromFile(input);
      if (lane === "cash") {
        setBankOffer(input);
        setStep("idle");
        setOpen(true);
        return;
      }
      setBankOffer(null);

      await withBusy(setBusy, async () => {
        try {
          const accounts =
            existingAccounts.length > 0
              ? existingAccounts
              : await fetchImportAccounts();
          if (existingAccounts.length === 0) {
            setExistingAccounts(accounts);
          }

          const prep = await prepareImportUploadFile(input, { broker: "auto" });
          setFile(prep.file);
          setBroker(prep.broker === "auto" ? "other" : prep.broker);
          setBrokerMessage(
            prep.notice ? copy.prepNotice(prep.notice, prep.broker) : null,
          );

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
          form.append("broker", "auto");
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
            reset();
            return;
          }

          const data = previewResult.data;
          const sheets = sheetsForLogbook(data.preview);
          setPreview(data.preview);
          setSelectedSheets(sheets);
          setTransactionAccountMapping(
            suggestTransactionAccountMapping(
              data.preview.transactionAccountKeys ?? [],
              accounts,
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
          setStep("confirm");
          setOpen(true);
        } catch (err) {
          const formatKey = importFormatErrorKey(err);
          if (formatKey) {
            toast.error(copy.validationError(formatKey));
          } else {
            toastCaptainError(copy.toasts.previewFailed, err);
          }
          reset();
        }
      });
    },
    [copy, existingAccounts, reset, toastCaptainError],
  );

  const startImport = useCallback(async () => {
    if (!file || !preview) return;
    const gate = canCommitImport(preview, {
      acknowledgeHoldingsSync: ackHoldingsSync,
      acknowledgeWarnings: ackWarnings,
      selectedSheets,
      transactionAccountMapping,
      existingAccounts,
      transactionInstrumentMapping,
      instrumentMapProposals: preview.instrumentMapProposals,
    });
    if (!gate.ok) {
      toast.error(copy.toasts.cannotImportTitle, {
        description: gate.reason ? copy.gateReason(gate.reason) : undefined,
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
    broker,
    existingAccounts,
    file,
    preview,
    selectedSheets,
    transactionAccountMapping,
    transactionInstrumentMapping,
    copy,
    toastCaptainError,
  ]);

  useEffect(() => {
    if (!job || step !== "importing" || !jobId) return;
    if (handledJobRef.current === jobId) return;

    if (job.status === "completed" && job.persist) {
      handledJobRef.current = jobId;
      const persistResult = job.persist;
      const focusedNew = transactionImportCommitFocus(
        transactionAccountMapping,
        existingAccounts,
        preview?.rowManifest,
      )?.newCount;
      const importRowCount =
        focusedNew ??
        preview?.transactionDuplicates?.importable ??
        preview?.transactions ??
        persistResult.counts.transactions;
      const fileName = file?.name ?? preview?.fileName ?? "import";
      const brokerId = broker === "auto" ? undefined : broker;
      writeLastImport({
        at: new Date().toISOString(),
        fileName,
        rowCount: importRowCount,
        broker: brokerId,
      });
      showCaptainResultToast(
        buildPortfolioImportResultModel(
          portfolioImportResultInputFromPersist(persistResult, formatLocale),
          copy.portfolioResult,
        ),
      );
      // Defer close/navigation so we don't setState synchronously in this effect.
      queueMicrotask(() => {
        handleOpenChange(false);
        invalidateBridgeSetupProgress(queryClient);
        invalidateCaptainBarStats(queryClient);
        router.refresh();
        router.push("/log");
      });
      return;
    }

    if (job.status === "failed") {
      handledJobRef.current = jobId;
      queueMicrotask(() => {
        startTransition(() => {
          setStep("confirm");
          setJobId(null);
        });
      });
      toast.error(copy.toasts.importFailed, {
        description: job.error ?? copy.toasts.importFailedFileDescription,
      });
    }
  }, [
    broker,
    copy,
    existingAccounts,
    file,
    formatLocale,
    handleOpenChange,
    job,
    jobId,
    preview,
    queryClient,
    router,
    step,
    transactionAccountMapping,
  ]);

  const commitGate = preview
    ? canCommitImport(preview, {
        acknowledgeHoldingsSync: ackHoldingsSync,
        acknowledgeWarnings: ackWarnings,
        selectedSheets,
        transactionAccountMapping,
        existingAccounts,
      })
    : { ok: false };
  const commitFocus = transactionImportCommitFocus(
    transactionAccountMapping,
    existingAccounts,
    scopedPreview?.rowManifest,
  );
  const importLabel = commitFocus
    ? copy.quickImport.importCommitAccountLabel(
        commitFocus.newCount,
        importAccountOptionLabel(commitFocus.account),
      )
    : copy.quickImport.importToLogbook;
  const noNewTrades = commitFocus?.newCount === 0;

  const subtitle = sheetSubtitle(
    preview?.fileName ?? file?.name,
    brokerMessage,
    copy.quickImport.defaultDescription,
  );

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept={IMPORT_ACCEPT_EXTENSIONS}
        className="sr-only"
        tabIndex={-1}
        aria-label={copy.quickImport.fabAria}
        onChange={(event) => {
          const selected = event.target.files?.[0];
          event.target.value = "";
          if (selected) void loadPreview(selected);
        }}
      />

      {busy && step === "idle" && !open ? (
        <div
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center md:bottom-8"
          role="status"
          aria-live="polite"
        >
          <div className="flex items-center gap-2 rounded-full border border-border/70 bg-card/95 px-4 py-2 text-sm shadow-lg backdrop-blur-sm">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {copy.quickImport.analyzingFile}
          </div>
        </div>
      ) : null}

      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          dismiss="drag"
          className="captain-sheet captain-trade-sheet captain-position-sheet flex h-full w-full flex-col gap-0 overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0"
        >
          <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
            <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
              {copy.quickImport.title}
            </SheetTitle>
            <SheetDescription className="captain-type-meta line-clamp-2 leading-relaxed text-muted-foreground">
              {subtitle}
            </SheetDescription>
          </SheetHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-5 md:px-7">
            {step === "idle" ? (
              <CaptainImportDropzone
                aria-label={copy.wizard.dropzoneAria}
                subtitleId="quick-import-dropzone-hint"
                title={copy.wizard.dropPrimary}
                subtitle={copy.wizard.brokerDropHint}
                formatLine={copy.notices.formatLabel}
                chooseLabel={copy.wizard.chooseFile}
                busyLabel={copy.quickImport.analyzingFile}
                busy={busy}
                dragOver={dragOver}
                onChooseFile={openFilePicker}
                onDragOver={() => setDragOver(true)}
                onDragLeave={() => setDragOver(false)}
                onDrop={(event) => {
                  setDragOver(false);
                  const dropped = event.dataTransfer.files?.[0];
                  if (dropped) void loadPreview(dropped);
                }}
              />
            ) : null}

            {step === "idle" && bankOffer ? (
              <div className="mt-3">
                <ImportLaneOffer
                  title={copy.wizard.laneMismatch.bankFile}
                  sentence={copy.wizard.laneMismatch.bankDetail}
                  actionLabel={copy.wizard.laneMismatch.useBank}
                  onAccept={() => {
                    const file = bankOffer;
                    setBankOffer(null);
                    setOpen(false);
                    openBankStatementImport([file]);
                  }}
                  onLater={() => setBankOffer(null)}
                />
              </div>
            ) : null}

            {step === "confirm" && preview && scopedPreview ? (
              <ImportConfirmPanel
                variant="sheet"
                preview={scopedPreview}
                selectedSheets={selectedSheets}
                existingAccounts={existingAccounts}
                transactionAccountMapping={transactionAccountMapping}
                onTransactionAccountMappingChange={setTransactionAccountMapping}
                instrumentMapProposals={
                  scopedPreview.instrumentMapProposals ??
                  preview.instrumentMapProposals
                }
                transactionInstrumentMapping={transactionInstrumentMapping}
                onTransactionInstrumentMappingChange={
                  setTransactionInstrumentMapping
                }
                instrumentTickerOptions={
                  scopedPreview.instrumentTickerOptions ??
                  preview.instrumentTickerOptions
                }
                acknowledgeHoldingsSync={ackHoldingsSync}
                acknowledgeWarnings={ackWarnings}
                onHoldingsSyncChange={setAckHoldingsSync}
                onWarningsChange={setAckWarnings}
              />
            ) : null}

            {step === "importing" ? (
              <ImportProgressPanel
                filename={
                  file?.name ??
                  job?.filename ??
                  copy.wizard.defaultWorkbookFilename
                }
                progress={
                  job?.status === "completed"
                    ? { phase: "completed", step: "done", current: 1, total: 1 }
                    : job?.progress
                }
                rowsImported={job?.rowsImported}
                rowsTotal={job?.rowsTotal}
              />
            ) : null}
          </div>

          <SheetFooter className="shrink-0 gap-3 border-t border-border/40 px-6 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-7">
            {step === "confirm" && preview && scopedPreview ? (
              <CaptainDecisionRow>
                <button
                  type="button"
                  className={BTN_OUTLINE}
                  disabled={busy}
                  onClick={reset}
                >
                  {copy.quickImport.back}
                </button>
                <button
                  type="button"
                  className={cn(
                    BTN_GOLD,
                    commitFocus &&
                      "h-auto whitespace-normal text-center leading-tight sm:h-auto",
                    (!commitGate.ok || busy || noNewTrades) && "opacity-55",
                  )}
                  disabled={!commitGate.ok || busy || noNewTrades}
                  aria-busy={busy}
                  onClick={() => void startImport()}
                >
                  {busy ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                  ) : null}
                  {importLabel}
                </button>
              </CaptainDecisionRow>
            ) : null}
            <CaptainHelpTopicLink
              href={QUICK_IMPORT_HELP_HREF}
              label={copy.quickImport.helpLink}
              ariaLabel={copy.quickImport.helpLinkAria}
            />
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}
