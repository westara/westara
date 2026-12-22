"use client";

import { AlertCircle, HandCoins } from "lucide-react";
import type { ReactNode } from "react";
import { BudgetStatementCheckBadge } from "@/components/captain/budget/budget-statement-check-badge";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { CaptainImportDropzone } from "@/components/captain/import/captain-import-dropzone";
import { BankCsvFormatGuidePanel } from "@/components/captain/intelligence/bank-csv-format-guide-panel";
import { ProfileSubsectionLabel } from "@/components/captain/profile-section-card";
import { Badge } from "@/components/ui/badge";
import { FormattedDate } from "@/components/ui/formatted-amount";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import { formatDate, formatEur } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BankCsvUploadPanelProps = {
  imp: BankCsvImportView;
  inModal: boolean;
  showStepLabel: boolean;
  /** Giro picker — rendered in the statement summary so destination is chosen first. */
  destination?: ReactNode;
};

export function BankCsvUploadPanel({
  imp,
  inModal,
  showStepLabel,
  destination,
}: BankCsvUploadPanelProps) {
  const { copy } = imp;
  const rangeStart = imp.parseSummary?.dateRangeStart ?? null;
  const rangeEnd = imp.parseSummary?.dateRangeEnd ?? null;
  const rangeStartLabel = rangeStart
    ? formatDate(rangeStart, imp.formatLocale)
    : null;
  const rangeEndLabel = rangeEnd
    ? formatDate(rangeEnd, imp.formatLocale)
    : null;

  return (
    <>
      <div
        className={cn(
          "space-y-3",
          /* Page card has a title; sheet has a header — only add a top seam on page embed. */
          !inModal && "border-t border-border/50 pt-4",
        )}
      >
        {/* Step label only on page embed (sheet/page title already covers it). */}
        {showStepLabel ? (
          <ProfileSubsectionLabel>
            {copy.uploadStepLabel}
          </ProfileSubsectionLabel>
        ) : null}

        {imp.result ? null : (
          <CaptainImportDropzone
            aria-label={copy.uploadAria}
            subtitleId="bank-import-dropzone-hint"
            icon={HandCoins}
            title={copy.dropzoneTitle}
            subtitle={
              imp.loading || imp.isParsingFile
                ? copy.loading.processingInBrowser
                : copy.dropzoneSubtitle
            }
            formatLine={copy.dropzoneFormatLine}
            chooseLabel={copy.chooseCsv}
            busyLabel={imp.loadingMessage || copy.dropzoneLoading}
            busy={imp.loading || imp.isParsingFile}
            dragOver={imp.dragOver}
            onChooseFile={imp.openFilePicker}
            onDragOver={() => imp.setDragOver(true)}
            onDragLeave={() => imp.setDragOver(false)}
            onDrop={(e) => {
              imp.setDragOver(false);
              void imp.handleFiles(e.dataTransfer.files);
            }}
            footer={
              <BankCsvFormatGuidePanel
                sampleCsvLabel={copy.sampleCsv}
                supportedFormatsLinkLabel={copy.supportedFormatsLink}
              />
            }
          />
        )}
      </div>

      {imp.parseError && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4">
          <div className="flex items-start gap-3">
            <AlertCircle
              className="mt-0.5 size-4 shrink-0 text-destructive"
              aria-hidden
            />
            <div className="min-w-0 flex-1 space-y-1">
              <div className="text-sm font-medium text-destructive">
                {copy.parseErrorTitle}
              </div>
              <p className="captain-type-meta text-muted-foreground text-pretty">
                {imp.parseError}
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    imp.setParseError(null);
                    imp.openFilePicker();
                  }}
                  className="captain-type-meta captain-focus-ring captain-touch rounded-sm font-medium text-destructive underline-offset-2 hover:underline"
                >
                  {copy.camt.tryAnotherFile}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {imp.parseSummary && !imp.parseError && (
        <div
          className={cn(
            "captain-whisper-enter rounded-xl border border-border/60 bg-card/40",
            "px-3 py-2.5 sm:px-4 sm:py-3",
          )}
        >
          <div
            className={cn(
              "flex flex-wrap items-center gap-x-3 gap-y-2",
              inModal && "gap-x-5",
            )}
          >
            <div className="inline-flex items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  "font-mono text-xs tracking-[0.5px]",
                  imp.parseSummary.isCamt &&
                    "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/5 text-[var(--captain-gold)]",
                )}
              >
                {imp.parseSummary.badgeLabel}
              </Badge>
              {imp.parseSummary.isCamt && (
                <CaptainInfoTip
                  text={copy.camt.infoText}
                  ariaLabel={copy.camt.infoAria}
                />
              )}
            </div>

            <span className="text-sm font-medium tabular-nums text-foreground">
              {imp.parseSummary.txCount}
            </span>
            {rangeStartLabel && rangeEndLabel ? (
              <span className="inline-flex items-baseline gap-2 whitespace-nowrap text-sm text-foreground">
                <FormattedDate text={rangeStartLabel} />
                {rangeStart !== rangeEnd ? (
                  <>
                    <span className="text-muted-foreground">–</span>
                    <FormattedDate text={rangeEndLabel} />
                  </>
                ) : null}
              </span>
            ) : null}

            <div className="ml-auto flex flex-wrap items-center justify-end gap-3 text-sm">
              <span className="font-mono font-medium tabular-nums text-[var(--captain-gold)]">
                {formatEur(
                  imp.parseSummary.totalIncomeEur,
                  false,
                  imp.formatLocale,
                )}
              </span>
              <span className="text-[var(--captain-gold)]/20">|</span>
              <span className="font-mono font-medium tabular-nums text-[var(--captain-crimson)]">
                {formatEur(
                  imp.parseSummary.totalExpenseEur,
                  false,
                  imp.formatLocale,
                )}
              </span>
            </div>
          </div>

          {(imp.effectiveIntegrity ?? imp.parseSummary.integrity).status ===
          "gap" ? (
            <div className="mt-3 border-t border-border/40 pt-3">
              <BudgetStatementCheckBadge
                integrity={imp.effectiveIntegrity ?? imp.parseSummary.integrity}
                onlyGap
              />
            </div>
          ) : imp.parseSummary.integrity.status === "unknown" &&
            imp.parseSummary.integrity.reason !== "multi_statement" &&
            imp.rows.length > 0 ? (
            <div className="mt-3 space-y-2 border-t border-border/40 pt-3">
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 captain-type-meta text-muted-foreground">
                  <span>{copy.statementCheck.openingLabel}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={imp.manualOpening}
                    onChange={(e) => imp.setManualOpening(e.target.value)}
                    placeholder={imp.balancePlaceholder}
                    className="captain-touch flex h-9 w-full rounded-md border border-border/60 bg-background px-2 dark:bg-[var(--surface-2)] font-mono text-sm tabular-nums text-foreground"
                    aria-label={copy.statementCheck.openingLabel}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <label className="space-y-1 captain-type-meta text-muted-foreground">
                  <span>{copy.statementCheck.closingLabel}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={imp.manualClosing}
                    onChange={(e) => imp.setManualClosing(e.target.value)}
                    placeholder={imp.balancePlaceholder}
                    className="captain-touch flex h-9 w-full rounded-md border border-border/60 bg-background px-2 dark:bg-[var(--surface-2)] font-mono text-sm tabular-nums text-foreground"
                    aria-label={copy.statementCheck.closingLabel}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </label>
                <p className="captain-type-meta text-muted-foreground sm:col-span-2">
                  {copy.statementCheck.manualBalancesHint}
                </p>
              </div>
            </div>
          ) : null}

          {destination ? (
            <div className="mt-3 space-y-1.5 border-t border-border/40 pt-3">
              {destination}
            </div>
          ) : null}
        </div>
      )}
    </>
  );
}
