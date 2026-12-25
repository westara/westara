"use client";

import { ChevronDown, Layers, Loader2 } from "lucide-react";
import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { ProfileToggleSwitch } from "@/components/captain/profile-toggle-switch";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import { accountOptionLabel } from "@/lib/captain/accounts/accounts-picker-client-shared";
import {
  bankCsvSaveOptionsAreDefault,
  presentBankCsvImpact,
} from "@/lib/captain/ai/bank-csv-import-ui-shared";
import {
  formatBankImportSignedDifference,
  formatBankImportStatementAmount,
} from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import { bankImportFleetCashReasonCopyKey } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  bankImportCreateFromFileTitleNeedsLast4,
  formatBankImportCreateFromFileMeta,
} from "@/lib/captain/budget/budget-import-label-shared";
import { formatDate, formatQtyCompact } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type BankCsvSavePieceProps = {
  imp: BankCsvImportView;
};

/** Open columns inside the statement card — no second border or fill. */
const IMPACT_WARN_TEXT_CLASS = "text-amber-800 dark:text-amber-300";

function impactSentence(imp: BankCsvImportView): string {
  const analysis = imp.activeDupAnalysis;
  if (!analysis) return imp.copy.merge.impactChecking;
  return imp.copy.merge.impact({
    mode: imp.effectiveMergeMode,
    newCount: analysis.newCount,
    skipped: analysis.dupCount,
    aisSkipped: analysis.aisDupCount,
    removeCount: analysis.replaceRemoveCount,
    total: analysis.total,
  });
}

function BankCsvImpactFigure({
  text,
  muted,
}: {
  text: string;
  muted: boolean;
}) {
  return (
    <div
      className={cn(
        "text-xl font-semibold leading-none",
        muted ? "text-muted-foreground" : "text-foreground",
      )}
      translate="no"
    >
      <FormattedNumericText text={text} announce={false} zero="figure" />
    </div>
  );
}

/**
 * One left-aligned pair. Columns hug their text so Skip does not sit at
 * mid-card. Same inset as the account field's text.
 */
function BankCsvImpactPair({
  addLabel,
  skipLabel,
  addFigure,
  skipFigure,
  addMuted,
}: {
  addLabel: string;
  skipLabel: string;
  addFigure: string;
  skipFigure: string;
  addMuted: boolean;
}) {
  return (
    <div
      className="grid max-w-full grid-cols-[minmax(0,auto)_minmax(0,auto)] gap-x-10"
      aria-hidden="true"
    >
      <p className="captain-type-label min-w-0 text-muted-foreground">
        {addLabel}
      </p>
      <p className="captain-type-label min-w-0 text-muted-foreground">
        {skipLabel}
      </p>
      <div className="min-w-0 pt-1.5">
        <BankCsvImpactFigure text={addFigure} muted={addMuted} />
      </div>
      <div className="min-w-0 pt-1.5">
        <BankCsvImpactFigure text={skipFigure} muted />
      </div>
    </div>
  );
}

function BankCsvImpactStatus({ imp }: BankCsvSavePieceProps) {
  const { copy } = imp;
  const analysis = imp.activeDupAnalysis;
  const presentation = presentBankCsvImpact({
    analyzing: imp.isAnalyzingDups,
    error: Boolean(imp.impactError),
    analysis: analysis
      ? {
          mode: imp.effectiveMergeMode,
          newCount: analysis.newCount,
          skipped: analysis.dupCount,
          aisSkipped: analysis.aisDupCount,
          removeCount: analysis.replaceRemoveCount,
          total: analysis.total,
        }
      : null,
  });
  const sentence =
    presentation.kind === "error"
      ? null
      : presentation.kind === "checking"
        ? copy.merge.impactChecking
        : impactSentence(imp);
  const qty = (count: number) => formatQtyCompact(count, imp.formatLocale);
  const skipReason =
    presentation.kind === "pair" && presentation.skipReason === "open_banking"
      ? copy.merge.impactKpiOpenBanking
      : presentation.kind === "pair" && presentation.skipReason === "saved"
        ? copy.merge.impactKpiSaved
        : null;
  const skipLabel = skipReason
    ? `${copy.merge.impactKpiSkip} · ${skipReason}`
    : copy.merge.impactKpiSkip;

  return (
    <div
      id="bank-import-impact"
      className="space-y-1.5"
      role="status"
      aria-live="polite"
      data-testid="bank-import-impact"
      data-impact-kind={presentation.kind}
    >
      {presentation.kind === "error" ? (
        <div
          className={cn(
            "flex flex-wrap items-center gap-x-2 gap-y-1 captain-type-meta",
            IMPACT_WARN_TEXT_CLASS,
          )}
        >
          <span>{copy.merge.impactError}</span>
          <button
            type="button"
            className="captain-touch font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
            onClick={() => imp.setImpactRetryToken((n) => n + 1)}
          >
            {copy.merge.impactRetry}
          </button>
        </div>
      ) : presentation.kind === "quiet" ? (
        <p
          className={cn(
            "captain-type-meta text-pretty",
            presentation.warnRemove
              ? IMPACT_WARN_TEXT_CLASS
              : "text-muted-foreground",
          )}
        >
          <FormattedNumericText text={sentence ?? ""} announce={false} />
        </p>
      ) : (
        <>
          <BankCsvImpactPair
            addLabel={copy.merge.impactKpiAdd}
            skipLabel={skipLabel}
            addFigure={
              presentation.kind === "checking"
                ? "—"
                : qty(presentation.addCount)
            }
            skipFigure={
              presentation.kind === "checking"
                ? "—"
                : qty(presentation.skipCount)
            }
            addMuted={presentation.kind === "checking"}
          />
          {presentation.kind === "checking" ? (
            <p
              className="inline-flex items-center gap-1.5 captain-type-meta text-muted-foreground"
              data-testid="bank-import-impact-loading"
            >
              <Loader2
                className="size-3.5 animate-spin text-[var(--captain-gold)] motion-reduce:animate-none"
                aria-hidden
              />
              {copy.merge.impactChecking}
            </p>
          ) : null}
          {presentation.kind === "pair" && presentation.removeCount > 0 ? (
            <p
              className="captain-type-meta text-pretty text-amber-700/90 dark:text-amber-400/90"
              aria-hidden="true"
            >
              <FormattedNumericText
                text={copy.merge.impactKpiRemove(qty(presentation.removeCount))}
                announce={false}
              />
            </p>
          ) : null}
        </>
      )}
      {presentation.kind === "pair" ? (
        <p className="sr-only">{sentence}</p>
      ) : null}
    </div>
  );
}

/** Giro destination — sits with the statement summary so captains pick an account first. */
export function BankCsvAccountDestination({ imp }: BankCsvSavePieceProps) {
  const { copy } = imp;
  const fileHint = imp.fileAccountHint;
  const fileHintText =
    fileHint?.kind === "mismatch"
      ? copy.saveSection.accountFileLast4Mismatch(fileHint.last4)
      : fileHint?.kind === "pick"
        ? copy.saveSection.accountFileLast4Pick(fileHint.last4)
        : null;
  const hasFileHintLine = Boolean(fileHintText);
  const accountHintId = [
    hasFileHintLine ? "bank-import-file-match-hint" : null,
    "bank-import-impact",
  ]
    .filter(Boolean)
    .join(" ");
  const createFromFileMeta = imp.createFromFileDraft
    ? formatBankImportCreateFromFileMeta(imp.createFromFileDraft)
    : null;

  return (
    <div data-testid="bank-import-destination">
      <div className="space-y-1.5">
        <Label
          htmlFor={imp.creatingFromFile ? undefined : "bank-csv-import-account"}
          className="captain-type-label text-muted-foreground"
        >
          {copy.saveSection.accountLabel}
        </Label>
        {imp.creatingFromFile && imp.createFromFileDraft ? (
          <div
            className="space-y-1.5"
            data-testid="bank-import-create-from-file"
          >
            <p className="text-sm font-medium text-foreground">
              {bankImportCreateFromFileTitleNeedsLast4(
                imp.createFromFileDraft.name,
                imp.createFromFileDraft.ibanLast4,
              )
                ? copy.saveSection.accountCreateFromFileTitle(
                    imp.createFromFileDraft.name,
                    imp.createFromFileDraft.ibanLast4 ?? "",
                  )
                : copy.saveSection.accountCreateFromFileTitleNamed(
                    imp.createFromFileDraft.name,
                  )}
            </p>
            {createFromFileMeta ? (
              <p className="captain-type-meta text-muted-foreground">
                {createFromFileMeta}
              </p>
            ) : null}
            <p className="captain-type-meta text-muted-foreground">
              {copy.saveSection.accountCreateFromFileHint}
            </p>
            {imp.bankImportAccountOptions.length > 0 ? (
              <button
                type="button"
                className="captain-touch captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                onClick={() => {
                  imp.setPreferExistingAccount(true);
                  imp.setAccountEdited(false);
                  imp.setAccountDraft("");
                }}
              >
                {copy.saveSection.accountUseExisting}
              </button>
            ) : null}
          </div>
        ) : imp.bankImportAccountOptions.length > 0 ? (
          <div className="space-y-1.5">
            <select
              id="bank-csv-import-account"
              value={imp.importAccountId}
              required
              onChange={(e) => {
                imp.setAccountEdited(true);
                imp.setAccountDraft(e.target.value);
              }}
              aria-label={copy.saveSection.accountAria}
              aria-describedby={accountHintId}
              className="budget-form-select budget-form-select--compact captain-touch h-10 w-full text-sm"
            >
              <option value="">{copy.saveSection.accountRequired}</option>
              {imp.bankImportAccountOptions.map((account) => (
                <option key={account.id} value={account.id}>
                  {accountOptionLabel(account)}
                </option>
              ))}
            </select>
            {imp.createFromFileDraft ? (
              <button
                type="button"
                className="captain-touch captain-type-meta font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
                onClick={() => {
                  imp.setPreferExistingAccount(false);
                  imp.setAccountEdited(false);
                  imp.setAccountDraft("");
                }}
              >
                {copy.saveSection.accountCreateFromFileInstead}
              </button>
            ) : null}
          </div>
        ) : (
          <p className="captain-type-meta text-muted-foreground">
            {copy.saveSection.accountEmpty}{" "}
            <a
              href="/accounts"
              className="font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-[var(--captain-gold)] hover:underline"
            >
              {copy.saveSection.accountCreateCta}
            </a>
          </p>
        )}
      </div>
      <div className="mt-3 space-y-2 px-3">
        {fileHintText &&
        imp.ibanGate?.code !== "mismatch" &&
        imp.ibanGate?.code !== "mixed_statement" ? (
          <p
            id="bank-import-file-match-hint"
            className={cn(
              "captain-type-meta",
              fileHint?.kind === "mismatch"
                ? "text-amber-800 dark:text-amber-300"
                : "text-muted-foreground",
            )}
          >
            {fileHintText}
          </p>
        ) : null}
        {imp.ibanGate?.code === "mismatch" ||
        imp.ibanGate?.code === "mixed_statement" ? (
          <p
            id="bank-import-iban-gate"
            className="captain-type-meta text-amber-800 dark:text-amber-300"
            role="alert"
            data-testid="bank-import-iban-gate"
          >
            {imp.ibanGate.code === "mixed_statement"
              ? copy.saveSection.accountMixedStatementRefuse
              : copy.saveSection.accountIbanMismatchRefuse}
          </p>
        ) : null}
        <BankCsvImpactStatus imp={imp} />
        {imp.activeDupAnalysis && imp.activeDupAnalysis.softSkipCount > 0 ? (
          <p
            className="captain-type-meta text-muted-foreground"
            data-testid="bank-import-soft-skip-count"
          >
            {copy.saveSection.softSkipCount(
              imp.activeDupAnalysis.softSkipCount,
            )}
          </p>
        ) : null}
        {imp.activeDupAnalysis && imp.activeDupAnalysis.linkCount > 0 ? (
          <p
            className="captain-type-meta text-muted-foreground"
            data-testid="bank-import-link-count"
          >
            {copy.saveSection.linkCount(imp.activeDupAnalysis.linkCount)}
          </p>
        ) : null}
        {imp.crossAccountWarning && imp.crossAccountWarning.count > 0 ? (
          <div
            className="space-y-0.5"
            data-testid="bank-import-cross-account-warning"
            role="status"
          >
            <p className="captain-type-meta text-amber-800 dark:text-amber-300">
              {copy.saveSection.crossAccountWarning(
                imp.crossAccountWarning.count,
                imp.crossAccountWarning.accountName ?? "",
              )}
            </p>
            {imp.crossAccountWarning.meExcludesOthers ? (
              <p className="captain-type-meta text-muted-foreground">
                {copy.saveSection.crossAccountMeHint}
              </p>
            ) : null}
          </div>
        ) : null}
        {/* No balance in the file: the page after saving asks for it. */}
        {!imp.fleetCashEligibility.eligible &&
        imp.fleetCashEligibility.reason !== "no_closing" ? (
          <p
            className="captain-type-meta text-muted-foreground"
            data-testid="bank-import-fleet-cash-unavailable"
            role="status"
          >
            {imp.fleetCashEligibility.reason
              ? copy.saveSection[
                  bankImportFleetCashReasonCopyKey(
                    imp.fleetCashEligibility.reason,
                  )
                ]
              : copy.saveSection.fleetCashNeedAccount}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Opening and closing balance by hand, for the statement check only. The
 * balance of an account without one is asked for after saving.
 */
function BankCsvManualBalances({ imp }: BankCsvSavePieceProps) {
  const { copy, parseSummary } = imp;
  if (
    !parseSummary ||
    parseSummary.printedBalance ||
    parseSummary.integrity.status !== "unknown" ||
    parseSummary.integrity.reason === "multi_statement"
  ) {
    return null;
  }
  const fields = [
    {
      id: "bank-csv-manual-opening",
      label: copy.statementCheck.openingLabel,
      value: imp.manualOpening,
      onChange: imp.setManualOpening,
    },
    {
      id: "bank-csv-manual-closing",
      label: copy.statementCheck.closingLabel,
      value: imp.manualClosing,
      onChange: imp.setManualClosing,
    },
  ];
  return (
    <div
      className="space-y-2 border-t border-border/30 pt-2.5"
      data-testid="bank-import-manual-balances"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {fields.map((field) => (
          <div key={field.id} className="space-y-1.5">
            <Label
              htmlFor={field.id}
              className="captain-type-label text-muted-foreground"
            >
              {field.label}
            </Label>
            <Input
              id={field.id}
              inputMode="decimal"
              value={field.value}
              onChange={(e) => field.onChange(e.target.value)}
              placeholder={imp.balancePlaceholder}
              autoComplete="off"
              spellCheck={false}
              className="captain-input captain-touch h-10 w-full font-mono text-sm tabular-nums"
            />
          </div>
        ))}
      </div>
      <p className="captain-type-meta text-muted-foreground">
        {copy.statementCheck.manualBalancesHint}
      </p>
    </div>
  );
}

export function BankCsvSaveOptionsPanel({ imp }: BankCsvSavePieceProps) {
  const { copy } = imp;

  return (
    <div className="space-y-2">
      {imp.takesPrintedBalance ? (
        <p
          className="text-sm text-pretty text-muted-foreground"
          data-testid="bank-import-takes-balance"
        >
          {copy.saveSection.takesBalance}
        </p>
      ) : imp.fleetCashEligibility.eligible ? (
        <div
          className="flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-muted/10 px-3 py-2.5"
          data-testid="bank-import-fleet-cash-toggle"
        >
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-1">
              <p className="text-sm font-medium text-foreground">
                {copy.saveSection.fleetCashLabel}
              </p>
              <CaptainInfoTip
                text={copy.saveSection.fleetCashHint}
                ariaLabel={copy.saveSection.fleetCashLabel}
              />
            </div>
            {imp.fleetCashEligibility.closing != null &&
            imp.fleetCashEligibility.asOfDate ? (
              <p className="mt-0.5 captain-type-meta tabular-nums text-muted-foreground">
                {imp.updateFleetCash
                  ? copy.saveSection.fleetCashWillSet(
                      formatBankImportStatementAmount(
                        imp.fleetCashEligibility.closing,
                        imp.formatLocale,
                      ),
                      imp.fleetCashEligibility.asOfDate,
                    )
                  : copy.saveSection.fleetCashAmount(
                      formatBankImportStatementAmount(
                        imp.fleetCashEligibility.closing,
                        imp.formatLocale,
                      ),
                      imp.fleetCashEligibility.asOfDate,
                    )}
              </p>
            ) : null}
            {imp.fleetCashChange ? (
              <p
                className="mt-0.5 captain-type-meta tabular-nums text-muted-foreground"
                data-testid="bank-import-fleet-cash-change"
              >
                {`${copy.saveSection.fleetCashChange(
                  formatBankImportStatementAmount(
                    imp.fleetCashChange.currentBalance,
                    imp.formatLocale,
                  ),
                  formatBankImportStatementAmount(
                    imp.fleetCashChange.nextBalance,
                    imp.formatLocale,
                  ),
                  formatDate(imp.fleetCashChange.nextAsOf, imp.formatLocale),
                )} · ${formatBankImportSignedDifference(
                  imp.fleetCashChange.difference,
                  imp.formatLocale,
                )}`}
              </p>
            ) : null}
            {!imp.updateFleetCash ? (
              <p className="mt-0.5 captain-type-meta text-muted-foreground">
                {imp.fleetCashEligibility.zeroClosing
                  ? copy.saveSection.fleetCashZeroHint
                  : copy.saveSection.fleetCashOffHint}
              </p>
            ) : null}
            {imp.updateFleetCash && imp.fleetCashEligibility.requiresConfirm ? (
              <p className="mt-0.5 captain-type-meta text-amber-800 dark:text-amber-300">
                {imp.fleetCashEligibility.zeroClosing
                  ? copy.saveSection.fleetCashZeroHint
                  : imp.fleetCashEligibility.integrityStatus === "gap"
                    ? copy.saveSection.fleetCashGapHint
                    : copy.saveSection.fleetCashUnknownHint}
              </p>
            ) : null}
          </div>
          <ProfileToggleSwitch
            checked={imp.updateFleetCash}
            ariaLabel={copy.saveSection.fleetCashAria}
            onCheckedChange={(next) => {
              imp.setFleetCashEdited(true);
              imp.setFleetCashDraft(next);
            }}
          />
        </div>
      ) : null}

      <div className="rounded-lg border border-border/40 bg-muted/5">
        <button
          type="button"
          aria-expanded={imp.saveOptionsOpen}
          aria-controls="bank-import-save-options"
          aria-label={copy.saveSection.optionsToggleAria}
          onClick={() => imp.setSaveOptionsOpen((open) => !open)}
          className="captain-touch flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-muted/20"
          data-testid="bank-import-save-options-toggle"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium text-foreground">
              {copy.saveSection.optionsToggle}
            </span>
            <span className="mt-0.5 block captain-type-meta text-muted-foreground">
              {bankCsvSaveOptionsAreDefault({
                includeExpenses: imp.includeExpenses,
                includeIncome: imp.includeIncome,
                excludeAccountTransfers: imp.excludeAccountTransfers,
                mergeMode: imp.effectiveMergeMode,
              })
                ? copy.saveSection.optionsSummaryDefault
                : copy.saveSection.optionsSummaryCustom}
              {imp.excludeAccountTransfers && imp.transferRowCount > 0
                ? imp.transferRowCount === 1
                  ? copy.saveSection.transfersSkipped(imp.transferRowCount)
                  : copy.saveSection.transfersSkippedPlural(
                      imp.transferRowCount,
                    )
                : null}
            </span>
          </span>
          <ChevronDown
            className={cn(
              "size-3.5 shrink-0 text-muted-foreground transition-transform duration-200 ease-out motion-reduce:transition-none",
              imp.saveOptionsOpen && "rotate-180",
            )}
            aria-hidden
          />
        </button>

        {imp.saveOptionsOpen ? (
          <div
            id="bank-import-save-options"
            className="space-y-2 border-t border-border/40 px-3 py-2.5"
          >
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <p className="text-sm text-foreground">
                  {copy.saveSection.spending}
                </p>
                <p className="mt-0.5 captain-type-meta tabular-nums text-muted-foreground">
                  {copy.saveSection.outflows(imp.expenseRowCount)}
                </p>
              </div>
              <ProfileToggleSwitch
                checked={imp.includeExpenses}
                ariaLabel={copy.saveSection.spending}
                onCheckedChange={imp.setIncludeExpenses}
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <p className="text-sm text-foreground">
                  {copy.saveSection.income}
                </p>
                <p className="mt-0.5 captain-type-meta tabular-nums text-muted-foreground">
                  {copy.saveSection.inflowsReceived(imp.incomeRowCount)}
                </p>
              </div>
              <ProfileToggleSwitch
                checked={imp.includeIncome}
                ariaLabel={copy.saveSection.income}
                onCheckedChange={imp.setIncludeIncome}
              />
            </div>

            <div className="flex items-center justify-between gap-3 py-1">
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1">
                  <p className="text-sm text-foreground">
                    {copy.saveSection.skipTransfers}
                  </p>
                  <CaptainInfoTip
                    text={copy.saveSection.skipTransfersHint}
                    ariaLabel={copy.saveSection.skipTransfers}
                  />
                </div>
                {imp.transferRowCount > 0 ? (
                  <p className="mt-0.5 captain-type-meta tabular-nums text-muted-foreground">
                    {copy.saveSection.transferRows(imp.transferRowCount)}
                  </p>
                ) : null}
              </div>
              <ProfileToggleSwitch
                checked={!imp.excludeAccountTransfers}
                disabled={!imp.includeExpenses && !imp.includeIncome}
                ariaLabel={copy.saveSection.skipTransfers}
                onCheckedChange={(next) =>
                  imp.setExcludeAccountTransfers(!next)
                }
              />
            </div>

            <div className="space-y-1.5 border-t border-border/30 pt-2.5">
              <Label
                htmlFor="bank-csv-import-label"
                className="captain-type-label text-muted-foreground"
              >
                {copy.saveSection.importLabel}
              </Label>
              <Input
                id="bank-csv-import-label"
                value={imp.importLabel}
                onChange={(e) => {
                  imp.setLabelEdited(true);
                  imp.setLabelDraft(e.target.value);
                }}
                placeholder={imp.importLabelPlaceholder}
                maxLength={500}
                aria-label={copy.saveSection.importLabelAria}
                className="captain-input captain-touch h-10 w-full text-sm"
              />
            </div>

            <BankCsvManualBalances imp={imp} />

            {(imp.activeDupAnalysis?.priorBankImportCount ?? 0) > 0 ? (
              <div className="space-y-1.5 border-t border-border/30 pt-2.5">
                <label className="captain-touch flex cursor-pointer items-start gap-3 py-1">
                  <input
                    type="checkbox"
                    className="mt-1 size-5 shrink-0 rounded border-input"
                    checked={imp.mergeMode === "replace"}
                    onChange={(event) =>
                      imp.setMergeMode(event.target.checked ? "replace" : "add")
                    }
                    aria-describedby="bank-import-replace-hint"
                    data-testid="bank-import-replace-checkbox"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm text-foreground">
                      {copy.saveSection.replaceLabel}
                    </span>
                    <span
                      id="bank-import-replace-hint"
                      className="mt-0.5 block captain-type-meta text-muted-foreground"
                    >
                      {copy.saveSection.replaceHint}
                    </span>
                  </span>
                </label>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      <p
        className="captain-type-meta text-muted-foreground"
        data-testid="bank-import-merge-hint"
      >
        {copy.merge.hint(imp.effectiveMergeMode)}
      </p>

      {(imp.savePlan.skippedExpenseCount > 0 ||
        imp.savePlan.skippedIncomeCount > 0 ||
        imp.savePlan.excludedTransferCount > 0) && (
        <p className="captain-type-meta text-muted-foreground">
          {imp.savePlan.excludedTransferCount > 0
            ? copy.saveSection.excludedTransfers(
                imp.savePlan.excludedTransferCount,
              )
            : null}
          {imp.savePlan.skippedExpenseCount + imp.savePlan.skippedIncomeCount >
          0
            ? copy.saveSection.skippedNoDate(
                imp.savePlan.skippedExpenseCount +
                  imp.savePlan.skippedIncomeCount,
              )
            : null}
        </p>
      )}
    </div>
  );
}

export function BankCsvSaveCta({ imp }: BankCsvSavePieceProps) {
  const { copy } = imp;

  return (
    <Button
      variant="gold"
      size="sm"
      className="captain-touch h-11 w-full gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:w-auto"
      disabled={imp.saveDisabled}
      title={
        imp.saveDisabled && imp.saveWouldChangeNothing && imp.activeDupAnalysis
          ? copy.merge.impact({
              mode: imp.effectiveMergeMode,
              newCount: imp.activeDupAnalysis.newCount,
              skipped: imp.activeDupAnalysis.dupCount,
              aisSkipped: imp.activeDupAnalysis.aisDupCount,
              removeCount: imp.activeDupAnalysis.replaceRemoveCount,
              total: imp.activeDupAnalysis.total,
            })
          : undefined
      }
      onClick={() => void imp.saveToBudget()}
    >
      {imp.applying ? (
        <Loader2 className="size-4 animate-spin" aria-hidden />
      ) : (
        <Layers className="size-4" aria-hidden />
      )}
      {imp.primarySaveLabel}
    </Button>
  );
}
