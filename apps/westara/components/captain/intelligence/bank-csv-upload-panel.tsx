"use client";

import { HandCoins, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { BudgetStatementCheckBadge } from "@/components/captain/budget/budget-statement-check-badge";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { CaptainImportDropzone } from "@/components/captain/import/captain-import-dropzone";
import { BankCsvFormatGuidePanel } from "@/components/captain/intelligence/bank-csv-format-guide-panel";
import { BankCsvReadProblemPanel } from "@/components/captain/intelligence/bank-csv-read-problem-panel";
import { ProfileSubsectionLabel } from "@/components/captain/profile-section-card";
import { Badge } from "@/components/ui/badge";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import { formatBankImportStatementAmount } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import {
  formatDate,
  formatDateDayLongMonth,
} from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

const LEFT_OUT_REASONS = ["unread", "pending", "otherList"] as const;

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

  const printed = imp.printedBalance;
  const counts = imp.parseSummary?.leftOut;
  const leftOut = LEFT_OUT_REASONS.map(
    (reason) => [reason, counts?.[reason] ?? 0] as const,
  ).filter(([, count]) => count > 0);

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

        {imp.result || imp.readProblems ? null : imp.isParsingFile ||
          imp.loading ? (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            data-testid="bank-import-preview-loading"
            className="rounded-xl border border-border/60 bg-card/40 px-4 py-8 text-center sm:px-6 sm:py-10"
          >
            <div
              className="mx-auto mb-3.5 flex size-11 items-center justify-center rounded-2xl border border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/10 text-[var(--captain-gold)]"
              aria-hidden
            >
              <Loader2 className="size-5 animate-spin motion-reduce:animate-none" />
            </div>
            <p className="text-sm font-medium text-foreground">
              {imp.loadingMessage || copy.loading.openingPreview}
            </p>
            <p className="mt-1 captain-type-meta text-muted-foreground">
              {copy.loading.processingInBrowser}
            </p>
            <div className="mx-auto mt-5 max-w-md space-y-2" aria-hidden>
              <div className="h-3 w-full animate-pulse rounded bg-muted/50 motion-reduce:animate-none" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-muted/40 motion-reduce:animate-none" />
              <div className="h-3 w-3/5 animate-pulse rounded bg-muted/30 motion-reduce:animate-none" />
            </div>
          </div>
        ) : (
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
                guide={copy.fileGuide}
              />
            }
          />
        )}
        {imp.result ||
        imp.readProblems ||
        imp.isParsingFile ||
        imp.loading ? null : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.historyTip}
          </p>
        )}
      </div>

      {imp.readProblems ? (
        <BankCsvReadProblemPanel
          problems={imp.readProblems}
          copy={copy}
          onChooseOther={inModal ? undefined : imp.openFilePicker}
          onDropFiles={(files) => void imp.handleFiles(files)}
        />
      ) : null}

      {imp.parseSummary && !imp.readProblems && (
        <div
          className={cn(
            "captain-whisper-enter rounded-xl border border-border/60 bg-card/40",
            "px-3 py-2.5 sm:px-4 sm:py-3",
          )}
        >
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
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
            <span className="text-[0.9375rem] font-semibold tabular-nums text-foreground">
              {copy.summary.bookings(imp.parseSummary.txCount)}
            </span>
            {rangeStartLabel && rangeEndLabel ? (
              <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap text-sm text-muted-foreground sm:ml-auto">
                <FormattedDate text={rangeStartLabel} />
                {rangeStart !== rangeEnd ? (
                  <>
                    <span>–</span>
                    <FormattedDate text={rangeEndLabel} />
                  </>
                ) : null}
              </span>
            ) : null}
          </div>

          <dl className="mt-2.5 divide-y divide-border/40 border-t border-border/40">
            <SummaryRow
              label={copy.importResult.income}
              amount={formatBankImportStatementAmount(
                imp.parseSummary.totalIncomeEur,
                imp.formatLocale,
              )}
            />
            <SummaryRow
              label={copy.importResult.expense}
              amount={formatBankImportStatementAmount(
                imp.parseSummary.totalExpenseEur,
                imp.formatLocale,
              )}
            />
            {printed ? (
              <SummaryRow
                label={copy.statementCheck.printedLabel}
                detail={copy.statementCheck.printedOn(
                  formatDateDayLongMonth(printed.asOfDate, imp.formatLocale),
                )}
                amount={formatBankImportStatementAmount(
                  printed.amount,
                  imp.formatLocale,
                )}
                negative={printed.amount < 0}
                testId="bank-import-printed-balance"
              />
            ) : null}
          </dl>

          {leftOut.length > 0 ? (
            <ul
              className="mt-2 list-none space-y-0.5 captain-type-meta text-muted-foreground text-pretty"
              data-testid="bank-import-left-out"
            >
              {leftOut.map(([reason, count]) => (
                <li key={reason}>{copy.leftOut(reason, count)}</li>
              ))}
            </ul>
          ) : null}

          {(imp.effectiveIntegrity ?? imp.parseSummary.integrity).status ===
          "gap" ? (
            <div className="mt-3 border-t border-border/40 pt-3">
              <BudgetStatementCheckBadge
                integrity={imp.effectiveIntegrity ?? imp.parseSummary.integrity}
                onlyGap
              />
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

function SummaryRow({
  label,
  detail,
  amount,
  negative = false,
  testId,
}: {
  label: string;
  detail?: string;
  amount: string;
  negative?: boolean;
  testId?: string;
}) {
  return (
    <div
      className="flex items-center justify-between gap-4 py-2.5"
      data-testid={testId}
    >
      <dt className="min-w-0 text-[0.9375rem] text-muted-foreground">
        {label}
        {detail ? (
          <span className="block captain-type-meta">{detail}</span>
        ) : null}
      </dt>
      <dd
        className={cn(
          "shrink-0 font-mono text-base font-medium tabular-nums",
          negative ? "text-[var(--captain-crimson)]" : "text-foreground",
        )}
      >
        <FormattedAmount text={amount} />
      </dd>
    </div>
  );
}
