"use client";

import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ClipboardPaste,
  FileUp,
  HandCoins,
  NotebookText,
} from "lucide-react";

import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import {
  BrokerExportGuide,
  StatementExportGuide,
} from "@/components/captain/import/broker-export-guide";
import { BrokerSelector } from "@/components/captain/import/broker-selector";
import { CaptainImportDropzone } from "@/components/captain/import/captain-import-dropzone";
import { CashSnapshot } from "@/components/captain/import/cash-snapshot";
import { ImportConfirmPanel } from "@/components/captain/import/import-confirm-panel";
import { ImportFileRouteCard } from "@/components/captain/import/import-file-route-card";
import { ImportIssuesTable } from "@/components/captain/import/import-issues-table";
import { ImportPreviewTable } from "@/components/captain/import/import-preview-table";
import { ImportProgressPanel } from "@/components/captain/import/import-progress-panel";
import { ImportSheetMap } from "@/components/captain/import/import-sheet-map";
import { ImportStepIndicator } from "@/components/captain/import/import-step-indicator";
import { ImportSuccessPanel } from "@/components/captain/import/import-success-panel";
import { ImportYearEndAumSection } from "@/components/captain/import/import-year-end-aum-section";
import { ImportPageNotices } from "@/components/captain/notices/notice-surfaces";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type ImportWizardProps,
  useImportWizard,
} from "@/hooks/use-import-wizard";
import { BUDGET_BANK_IMPORT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import {
  soleMappedImportAccount,
  transactionImportCommitFocus,
  transactionImportFocus,
} from "@/lib/captain/import/import-confirm-focus-shared";
import {
  activityAlreadyInLogbookCount,
  importHealthTone,
  isLogbookOnlyImport,
  shouldSkipImportSheetReview,
} from "@/lib/captain/import/import-preview-shared";
import { importAccountOptionLabel } from "@/lib/captain/import/import-transaction-accounts-shared";
import {
  type ImportWizardMode,
  summarizeLogbookImportPreview,
} from "@/lib/captain/import/import-wizard-shared";
import {
  hasImportableYearEndRows,
  importCommitBlockedByEmptyActivity,
  importWizardBlockedByDuplicates,
} from "@/lib/captain/import/import-year-end-aum-shared";
import { brokerTemplateHref } from "@/lib/captain/import/parsers/broker-presets-shared";
import {
  QUICK_IMPORT_HELP_HREF,
  snapshotImportFiles,
} from "@/lib/captain/import/quick-import-shared";
import { noticeImportFileId } from "@/lib/captain/notices/notice-sources-shared";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

/** Unified accept list — broker CSV/JSON + bank CSV/CAMT XML/ZIP. */
const UNIFIED_IMPORT_ACCEPT = ".csv,.json,.xml,.zip,.txt";

/** Mode toggle pills share one glyph each (logbook · actuals). */
const MODE_ICONS = {
  portfolio: NotebookText,
  cash: HandCoins,
} as const;

const BTN_GOLD = `${LOGBOOK_FORM_BTN_GOLD} captain-focus-ring captain-touch h-11 min-h-11 gap-2 px-4 font-cta sm:h-10 sm:min-h-10`;

/** Quiet peers of the import help link — 44px hit, meta type. */
const IMPORT_FILE_HELP_LINK =
  "captain-type-meta captain-focus-ring inline-flex min-h-11 items-center rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

export type { ImportWizardProps };

export function ImportWizard(props: ImportWizardProps) {
  const { money } = useFormatBaseMoney();
  const budgetCopy = useBudgetCopy();
  const {
    copy,
    fileInputRef,
    step,
    setStep,
    file,
    preview,
    persist,
    busy,
    dragOver,
    setDragOver,
    ackHoldingsSync,
    setAckHoldingsSync,
    ackWarnings,
    setAckWarnings,
    mode,
    broker,
    setBroker,
    brokerMessage,
    columnMapping,
    setColumnMapping,
    csvHeaders,
    csvSampleRows,
    showColumnMapper,
    scopeForce,
    lastImport,
    selectedSheets,
    transactionAccountMapping,
    setTransactionAccountMapping,
    transactionInstrumentMapping,
    setTransactionInstrumentMapping,
    yearEndBundle,
    yearEndEnabled,
    setYearEndEnabled,
    yearEndReady,
    yearEndConflictPolicy,
    setYearEndConflictPolicy,
    yearEndRowOverrides,
    yearEndResult,
    yearEndCommitting,
    showExportHelp,
    setShowExportHelp,
    showCashBalance,
    setShowCashBalance,
    showOptions,
    setShowOptions,
    job,
    existingAccounts,
    fromOnboarding,
    router,
    scopedPreview,
    cashAccounts,
    syncMode,
    reset,
    updateYearEndRowOverride,
    updateSelectedSheets,
    loadPreview,
    pasteFromClipboard,
    pendingAmbiguousFiles,
    setPendingAmbiguousFiles,
    unsupportedFile,
    setUnsupportedFile,
    receiveImportFiles,
    chooseAmbiguousLane,
    startImport,
    inspectGate,
    commitGate,
  } = useImportWizard(props);
  const commitFocus = selectedSheets.includes("transactions")
    ? transactionImportCommitFocus(
        transactionAccountMapping,
        existingAccounts,
        scopedPreview?.rowManifest,
      )
    : null;
  const importFocus = selectedSheets.includes("transactions")
    ? transactionImportFocus(
        scopedPreview?.rowManifest,
        soleMappedImportAccount(transactionAccountMapping, existingAccounts)
          ?.id ?? null,
      )
    : null;
  const importLabel = commitFocus
    ? copy.quickImport.importCommitAccountLabel(
        commitFocus.newCount,
        importAccountOptionLabel(commitFocus.account),
      )
    : copy.commitLabel(selectedSheets);
  const noNewTrades = importCommitBlockedByEmptyActivity({
    newTradeCount: commitFocus?.newCount ?? null,
    yearEndReady,
  });
  const parserIsClean =
    scopedPreview != null &&
    scopedPreview.summary.blocking === 0 &&
    scopedPreview.errors.length === 0 &&
    scopedPreview.warnings.length === 0;
  const alreadyCount =
    scopedPreview != null && parserIsClean
      ? activityAlreadyInLogbookCount(scopedPreview)
      : 0;
  // Activity duplicates hide Continue. Year-end opt-in still needs confirm.
  const duplicatesBlockWizard = importWizardBlockedByDuplicates({
    alreadyInLogbookCount: alreadyCount,
    yearEndReady,
  });
  const skipSheetReview =
    preview != null && scopedPreview != null
      ? shouldSkipImportSheetReview({
          needsColumnMapping: showColumnMapper,
          sheets: preview.sheets,
          blockingCount: scopedPreview.summary.blocking,
          scope: scopeForce,
        })
      : false;
  const isCashMode = mode === "cash";
  const pendingFileName =
    pendingAmbiguousFiles && pendingAmbiguousFiles.length > 0
      ? pendingAmbiguousFiles.length === 1
        ? pendingAmbiguousFiles[0].name
        : `${pendingAmbiguousFiles[0].name} (+${pendingAmbiguousFiles.length - 1})`
      : null;

  return (
    <div
      className={cn(
        "mx-auto w-full",
        // Choose stays focused; later steps need table room.
        step === "choose" || (step === "confirm" && duplicatesBlockWizard)
          ? "max-w-xl space-y-5"
          : step === "importing" || step === "complete"
            ? "max-w-2xl space-y-5"
            : "max-w-6xl space-y-5",
      )}
    >
      {/* Step rail only after a file is chosen — empty state stays simple. */}
      {step !== "choose" && !(step === "confirm" && duplicatesBlockWizard) ? (
        <ImportStepIndicator active={step} />
      ) : null}

      <ImportPageNotices
        step={step}
        issueCount={
          (scopedPreview?.errors.length ?? 0) +
          (scopedPreview?.warnings.length ?? 0)
        }
        fileId={file ? noticeImportFileId(file) : ""}
        onShowIssues={() => setStep("inspect")}
      />

      {step === "choose" ? (
        <div className="fleet-stagger space-y-5">
          {/* Drop first — auto-routes broker exports and bank statements */}
          <div className="space-y-3">
            <Label
              htmlFor={
                isCashMode
                  ? "bank-import-file-input"
                  : "fleet-import-file-input"
              }
              className="sr-only"
            >
              {isCashMode
                ? copy.wizard.householdRedirect.fileInputAria
                : copy.wizard.brokerExportFileAria}
            </Label>
            <input
              ref={fileInputRef}
              id={
                isCashMode
                  ? "bank-import-file-input"
                  : "fleet-import-file-input"
              }
              data-testid={
                isCashMode ? "bank-import-file" : "fleet-import-file"
              }
              name={isCashMode ? "bank-import-file" : "fleet-import-file"}
              type="file"
              accept={UNIFIED_IMPORT_ACCEPT}
              multiple
              className="sr-only"
              onChange={(e) => {
                const files = snapshotImportFiles(e.target.files);
                e.target.value = "";
                if (files.length) void receiveImportFiles(files);
              }}
            />

            <CaptainImportDropzone
              aria-label={copy.wizard.dropzoneAria}
              subtitleId="import-dropzone-hint"
              icon={FileUp}
              title={copy.wizard.unifiedDropTitle}
              subtitle={copy.wizard.unifiedDropSubtitle}
              formatLine={copy.wizard.unifiedFormatLine}
              chooseLabel={copy.wizard.chooseFile}
              busyLabel={copy.wizard.analyzingFile}
              busy={busy}
              dragOver={dragOver}
              onChooseFile={() => fileInputRef.current?.click()}
              onDragOver={() => setDragOver(true)}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                setDragOver(false);
                const files = snapshotImportFiles(e.dataTransfer.files);
                if (files.length) void receiveImportFiles(files);
              }}
              secondaryAction={
                <button
                  type="button"
                  className="captain-type-meta captain-focus-ring inline-flex min-h-10 items-center justify-center gap-1.5 rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                  onClick={() => void pasteFromClipboard()}
                  disabled={busy}
                >
                  <ClipboardPaste className="size-3.5" aria-hidden />
                  {copy.wizard.pasteTable}
                </button>
              }
              footer={
                pendingFileName || unsupportedFile || lastImport ? (
                  <div className="mt-3 space-y-3">
                    {pendingFileName ? (
                      <ImportFileRouteCard
                        kind="ambiguous"
                        fileName={pendingFileName}
                        copy={copy.wizard.autoRoute}
                        onChooseLane={chooseAmbiguousLane}
                        onDismiss={() => setPendingAmbiguousFiles(null)}
                      />
                    ) : null}
                    {unsupportedFile ? (
                      <ImportFileRouteCard
                        kind="unsupported"
                        fileName={unsupportedFile.fileName}
                        reason={unsupportedFile.reason}
                        copy={copy.wizard.autoRoute}
                        onShowExportGuide={() => {
                          if (
                            !isCashMode &&
                            /auszug|umsatz|konto|statement|giro|sparkasse|revolut|n26|wise/i.test(
                              unsupportedFile.fileName,
                            )
                          ) {
                            syncMode("cash");
                          }
                          setShowExportHelp(true);
                        }}
                        onDismiss={() => setUnsupportedFile(null)}
                      />
                    ) : null}
                    {lastImport ? (
                      <p className="captain-type-meta px-0.5 text-center text-muted-foreground sm:text-left">
                        <span className="font-medium text-foreground/75">
                          {copy.wizard.lastImport}
                        </span>
                        {" · "}
                        {lastImport.rowCount != null
                          ? copy.wizard.lastImportMetaRows(
                              lastImport.fileName,
                              copy.lastImportAge(lastImport.at),
                              lastImport.rowCount,
                            )
                          : copy.wizard.lastImportMeta(
                              lastImport.fileName,
                              copy.lastImportAge(lastImport.at),
                            )}
                      </p>
                    ) : null}
                  </div>
                ) : null
              }
            />
          </div>

          {/* Quiet secondary strip: optional lane focus + power options */}
          <div className="space-y-3 border-t border-border/40 pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <fieldset className="min-w-0 border-0 p-0">
                <legend className="sr-only">
                  {copy.wizard.modeSelectAria}
                </legend>
                <div className="inline-flex max-w-full items-center rounded-full border border-border/55 bg-muted/20 p-0.5">
                  {copy.modeOptions.map((option) => {
                    const optionValue = option.value as ImportWizardMode;
                    const active = mode === optionValue;
                    const Icon = MODE_ICONS[optionValue];
                    return (
                      <button
                        key={optionValue}
                        type="button"
                        data-testid={`import-mode-${optionValue}`}
                        className={cn(
                          "captain-touch captain-focus-ring inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 captain-type-meta font-medium transition-[background-color,color] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)] sm:min-h-8",
                          active
                            ? "bg-background text-foreground shadow-xs dark:bg-[var(--surface-3)]"
                            : "text-muted-foreground hover:text-foreground",
                        )}
                        aria-pressed={active}
                        onClick={() => {
                          setShowCashBalance(false);
                          setShowOptions(true);
                          setUnsupportedFile(null);
                          if (pendingAmbiguousFiles?.length) {
                            chooseAmbiguousLane(optionValue);
                            return;
                          }
                          syncMode(optionValue);
                        }}
                      >
                        <Icon
                          className="size-3.5 shrink-0"
                          strokeWidth={1.6}
                          aria-hidden
                        />
                        <span className="truncate">{option.label}</span>
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {isCashMode ? (
                <button
                  type="button"
                  className="captain-touch captain-type-meta captain-focus-ring inline-flex min-h-10 items-center rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline sm:min-h-8"
                  aria-expanded={showCashBalance}
                  onClick={() => setShowCashBalance((v) => !v)}
                >
                  {showCashBalance
                    ? copy.wizard.householdRedirect.cashBalanceToggleOpen
                    : copy.wizard.householdRedirect.cashBalanceToggle}
                </button>
              ) : (
                <button
                  type="button"
                  className="captain-touch captain-type-meta captain-focus-ring inline-flex min-h-10 items-center rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline sm:min-h-8"
                  aria-expanded={showOptions}
                  onClick={() => setShowOptions((v) => !v)}
                >
                  {showOptions
                    ? copy.wizard.optionsToggleOpen
                    : copy.wizard.optionsToggle}
                </button>
              )}
            </div>

            {isCashMode && showCashBalance ? (
              <div className="rounded-xl border border-border/45 bg-muted/10 px-3.5 py-3.5 sm:px-4">
                <p className="mb-3 text-sm font-semibold tracking-tight text-foreground">
                  {copy.cash.title}
                </p>
                <CashSnapshot
                  cashAccounts={cashAccounts}
                  fromOnboarding={fromOnboarding}
                  onSaved={() => router.refresh()}
                />
              </div>
            ) : null}

            {!isCashMode && showOptions ? (
              <div className="rounded-xl border border-border/45 bg-muted/10 px-3.5 py-3.5 sm:px-4">
                <BrokerSelector
                  value={broker}
                  onChange={setBroker}
                  disabled={busy}
                />
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      {step === "inspect" && preview && scopedPreview ? (
        <div className="fleet-stagger space-y-4">
          <section className="rounded-xl border border-border/50 bg-card/30 px-4 py-5 sm:px-5 sm:py-6">
            <header className="flex flex-col gap-3 border-b border-border/40 pb-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-foreground sm:text-lg">
                  {copy.wizard.logbookMapping}
                </h2>
                <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
                  {copy.wizard.mappingDescription({
                    fileName: preview.fileName ?? file?.name ?? "",
                    brokerMessage: brokerMessage ? ` · ${brokerMessage}` : "",
                    tabCount: preview.sheetNames.length,
                    selectedCount: selectedSheets.length,
                  })}
                  {" · "}
                  {isLogbookOnlyImport(selectedSheets)
                    ? copy.wizard.selectionActivityOnly
                    : copy.wizard.selectionWithExtras}
                </p>
              </div>
              <Badge
                variant="outline"
                className={cn(
                  "shrink-0 self-start font-medium",
                  alreadyCount > 0
                    ? "border-border/60 text-muted-foreground"
                    : importHealthTone(scopedPreview.summary.health),
                )}
              >
                {alreadyCount > 0
                  ? copy.wizard.nothingNew
                  : copy.healthLabel(scopedPreview.summary.health)}
              </Badge>
            </header>

            <div className="space-y-5 pt-5">
              {scopedPreview.totalAum != null ? (
                <p className="font-mono text-sm tabular-nums text-[var(--captain-gold)]">
                  {copy.wizard.estAum(money(scopedPreview.totalAum))}
                </p>
              ) : null}

              {alreadyCount > 0 ? (
                <p className="text-base text-pretty text-foreground">
                  {copy.wizard.alreadyInLogbook(alreadyCount)}
                </p>
              ) : null}

              {alreadyCount === 0 &&
              selectedSheets.includes("transactions") &&
              preview.transactionDuplicates != null ? (
                <p className="captain-type-meta text-muted-foreground text-pretty">
                  {(() => {
                    const summary = summarizeLogbookImportPreview(
                      scopedPreview,
                      transactionAccountMapping,
                    );
                    const serverExisting =
                      preview.transactionDuplicates?.existing ?? 0;
                    const workbook =
                      preview.transactionDuplicates?.workbook ?? 0;
                    const newCount = importFocus?.newCount;
                    const onDepot = importFocus?.duplicateCount;
                    if (newCount != null && onDepot != null) {
                      return copy.logbookPreviewSummary(
                        summary.total,
                        newCount,
                        onDepot + workbook,
                        summary.mappedAccounts,
                        onDepot === serverExisting ? summary.manual : 0,
                      );
                    }
                    return copy.logbookPreviewSummary(
                      summary.total,
                      summary.importable,
                      summary.duplicates,
                      summary.mappedAccounts,
                      summary.manual,
                    );
                  })()}
                </p>
              ) : null}

              <ImportSheetMap
                sheets={preview.sheets}
                selectedSheets={selectedSheets}
                onSelectionChange={updateSelectedSheets}
              />
              {hasImportableYearEndRows(yearEndBundle) ? (
                <ImportYearEndAumSection
                  key={file?.name ?? "year-end"}
                  bundle={yearEndBundle}
                  enabled={yearEndEnabled}
                  onEnabledChange={setYearEndEnabled}
                  conflictPolicy={yearEndConflictPolicy}
                  onConflictPolicyChange={setYearEndConflictPolicy}
                  rowOverrides={yearEndRowOverrides}
                  onRowOverrideChange={updateYearEndRowOverride}
                  variant="inspect"
                  initialPreviewExpanded
                />
              ) : null}
              {showColumnMapper && csvHeaders.length > 0 ? (
                <ImportPreviewTable
                  headers={csvHeaders}
                  mapping={columnMapping}
                  onMappingChange={setColumnMapping}
                  sampleRows={csvSampleRows}
                />
              ) : null}

              <ImportIssuesTable
                errors={scopedPreview.errors}
                warnings={scopedPreview.warnings}
                showClean={
                  alreadyCount === 0 &&
                  scopedPreview.summary.health !== "blocked"
                }
              />

              {showColumnMapper && file ? (
                <Button
                  type="button"
                  variant="outline"
                  className="captain-touch"
                  disabled={busy}
                  onClick={() => void loadPreview(file, columnMapping)}
                >
                  {copy.wizard.reparseWithMapping}
                </Button>
              ) : null}

              <div className="flex flex-col gap-2 border-t border-border/40 pt-4 sm:flex-row sm:justify-between">
                <Button
                  type="button"
                  variant="ghost"
                  className="captain-touch order-2 sm:order-1"
                  onClick={reset}
                >
                  <ArrowLeft className="size-4" aria-hidden />
                  {copy.wizard.chooseAnotherFile}
                </Button>
                {duplicatesBlockWizard ? null : (
                  <Button
                    type="button"
                    variant="gold"
                    className={cn(
                      BTN_GOLD,
                      "order-1 w-full sm:order-2 sm:w-auto",
                    )}
                    disabled={!inspectGate.ok}
                    onClick={() => setStep("confirm")}
                  >
                    {copy.wizard.continueToConfirm}
                    <ArrowRight className="size-4" aria-hidden />
                  </Button>
                )}
              </div>
              {!duplicatesBlockWizard &&
              !inspectGate.ok &&
              inspectGate.reason ? (
                <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
                  <AlertCircle className="size-4 shrink-0" aria-hidden />
                  {inspectGate.reason
                    ? copy.gateReason(inspectGate.reason)
                    : null}
                </p>
              ) : null}
            </div>
          </section>
        </div>
      ) : null}

      {step === "confirm" &&
      preview &&
      scopedPreview &&
      duplicatesBlockWizard ? (
        <div className="fleet-stagger space-y-4">
          <section className="rounded-xl border border-border/50 bg-card/30 px-4 py-5 sm:px-5 sm:py-6">
            <p className="text-base text-pretty text-foreground">
              {copy.wizard.alreadyInLogbook(alreadyCount)}
            </p>
          </section>
          <Button
            type="button"
            variant="ghost"
            className="captain-touch"
            onClick={reset}
          >
            <ArrowLeft className="size-4" aria-hidden />
            {copy.wizard.chooseAnotherFile}
          </Button>
        </div>
      ) : null}

      {step === "confirm" &&
      preview &&
      scopedPreview &&
      !duplicatesBlockWizard ? (
        <div className="fleet-stagger space-y-4">
          <section className="rounded-xl border border-border/50 bg-card/30 px-4 py-5 sm:px-5 sm:py-6">
            <ImportConfirmPanel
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
            {hasImportableYearEndRows(yearEndBundle) ? (
              <div className="mt-5 border-t border-border/40 pt-5">
                <ImportYearEndAumSection
                  bundle={yearEndBundle}
                  enabled={yearEndEnabled}
                  onEnabledChange={setYearEndEnabled}
                  conflictPolicy={yearEndConflictPolicy}
                  onConflictPolicyChange={setYearEndConflictPolicy}
                  rowOverrides={yearEndRowOverrides}
                  onRowOverrideChange={updateYearEndRowOverride}
                  variant="confirm"
                />
              </div>
            ) : null}
          </section>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-between">
            <Button
              type="button"
              variant="ghost"
              className="captain-touch order-2 sm:order-1"
              onClick={() => (skipSheetReview ? reset() : setStep("inspect"))}
            >
              <ArrowLeft className="size-4" aria-hidden />
              {skipSheetReview
                ? copy.wizard.chooseAnotherFile
                : copy.wizard.backToMapping}
            </Button>
            <Button
              type="button"
              data-testid="import-fleet-submit"
              variant="gold"
              className={cn(
                BTN_GOLD,
                "order-1 w-full sm:order-2 sm:w-auto",
                commitFocus &&
                  "h-auto whitespace-normal text-center leading-tight sm:h-auto",
              )}
              disabled={!commitGate.ok || busy || noNewTrades}
              aria-busy={busy}
              onClick={() => void startImport()}
            >
              {importLabel}
            </Button>
          </div>
          {!commitGate.ok && commitGate.reason ? (
            <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
              <AlertCircle className="size-4 shrink-0" aria-hidden />
              {commitGate.reason ? copy.gateReason(commitGate.reason) : null}
            </p>
          ) : null}
        </div>
      ) : null}

      {step === "importing" ? (
        <ImportProgressPanel
          filename={
            file?.name ?? job?.filename ?? copy.wizard.defaultWorkbookFilename
          }
          progress={
            (job?.status === "completed"
              ? { phase: "completed", step: "done", current: 1, total: 1 }
              : job?.progress) ?? {
              phase: "importing",
              step: yearEndCommitting ? "year-end-aum" : "queue",
              current: 0,
              total: 1,
            }
          }
          rowsImported={job?.rowsImported}
          rowsTotal={job?.rowsTotal}
          detail={yearEndCommitting ? copy.wizard.yearEndImporting : undefined}
        />
      ) : null}

      {step === "complete" && preview && persist ? (
        <div className="fleet-stagger animate-in fade-in-0 duration-500">
          <ImportSuccessPanel
            preview={preview}
            persist={persist}
            yearEndResult={yearEndResult}
            fromOnboarding={fromOnboarding}
          />
        </div>
      ) : null}

      <div className="border-t border-border/20 pt-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <CaptainHelpTopicLink
            href={
              mode === "cash"
                ? BUDGET_BANK_IMPORT_HELP_HREF
                : QUICK_IMPORT_HELP_HREF
            }
            label={copy.quickImport.helpLink}
            ariaLabel={
              mode === "cash"
                ? budgetCopy.spendPage.helpBankImportAria
                : copy.quickImport.helpLinkAria
            }
          />
          {step === "choose" ? (
            <button
              type="button"
              className={IMPORT_FILE_HELP_LINK}
              aria-expanded={showExportHelp}
              onClick={() => setShowExportHelp((v) => !v)}
            >
              {showExportHelp
                ? copy.wizard.hideExportGuide
                : copy.wizard.exportGuide}
            </button>
          ) : null}
          {step === "choose" && mode !== "cash" ? (
            <>
              <a
                href="/api/import/template"
                download
                className={IMPORT_FILE_HELP_LINK}
              >
                {copy.wizard.templateLink}
              </a>
              {brokerTemplateHref(broker) ? (
                <a
                  href={brokerTemplateHref(broker) ?? "#"}
                  download
                  className={IMPORT_FILE_HELP_LINK}
                >
                  {copy.wizard.oneClickTemplate}
                </a>
              ) : null}
            </>
          ) : null}
        </div>
        {step === "choose" && showExportHelp ? (
          <div className="mt-2 rounded-lg border border-border/40 bg-background/40 px-3 py-3">
            {mode === "cash" ? (
              <StatementExportGuide />
            ) : (
              <BrokerExportGuide broker={broker} />
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
