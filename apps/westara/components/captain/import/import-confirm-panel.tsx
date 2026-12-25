"use client";

import { AlertTriangle } from "lucide-react";
import { useState } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { ImportInstrumentMap } from "@/components/captain/import/import-instrument-map";
import { ImportRowReview } from "@/components/captain/import/import-row-review";
import { ImportTransactionAccountMap } from "@/components/captain/import/import-transaction-account-map";
import { Label } from "@/components/ui/label";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useImportCopy } from "@/hooks/use-import-copy";

import type { ImportPreview, ImportSheetKey } from "@/lib/captain/core/types";
import {
  isNewImportRowForAccount,
  rowViewForAccount,
  soleMappedImportAccount,
  summaryWithoutWorkbookAccount,
  transactionImportFocus,
} from "@/lib/captain/import/import-confirm-focus-shared";
import {
  focusInstrumentMapProposals,
  type ImportInstrumentMapProposal,
  type TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import {
  type ImportAccountOption,
  importAccountOptionLabel,
  type TransactionAccountMapping,
} from "@/lib/captain/import/import-transaction-accounts-shared";
import { cn } from "@/lib/utils";

type ImportConfirmPanelProps = {
  preview: ImportPreview;
  selectedSheets: ImportSheetKey[];
  existingAccounts: ImportAccountOption[];
  transactionAccountMapping: TransactionAccountMapping;
  onTransactionAccountMappingChange: (
    mapping: TransactionAccountMapping,
  ) => void;
  instrumentMapProposals?: ImportInstrumentMapProposal[];
  transactionInstrumentMapping?: TransactionInstrumentMapping;
  onTransactionInstrumentMappingChange?: (
    mapping: TransactionInstrumentMapping,
  ) => void;
  instrumentTickerOptions?: string[];
  acknowledgeHoldingsSync: boolean;
  acknowledgeWarnings: boolean;
  onHoldingsSyncChange: (value: boolean) => void;
  onWarningsChange: (value: boolean) => void;
  /** Sheet layout: quieter chrome, no repeated filename story. */
  variant?: "default" | "sheet";
};

export function ImportConfirmPanel({
  preview,
  selectedSheets,
  existingAccounts,
  transactionAccountMapping,
  onTransactionAccountMappingChange,
  instrumentMapProposals = [],
  transactionInstrumentMapping = {},
  onTransactionInstrumentMappingChange,
  instrumentTickerOptions = [],
  acknowledgeHoldingsSync,
  acknowledgeWarnings,
  onHoldingsSyncChange,
  onWarningsChange,
  variant = "default",
}: ImportConfirmPanelProps) {
  const { money } = useFormatBaseMoney();
  const copy = useImportCopy();
  const [showAllRows, setShowAllRows] = useState(false);
  const isSheet = variant === "sheet";
  const needsWarningAck = preview.summary.health === "warnings";
  const suspiciousCount = preview.rowManifestStats?.suspicious ?? 0;
  const skippedCount = preview.rowManifestStats?.skipped ?? 0;
  const existingDupes = preview.transactionDuplicates?.existing ?? 0;
  const workbookDupes = preview.transactionDuplicates?.workbook ?? 0;
  const manualDuplicateCount = preview.transactionDuplicates?.manual ?? 0;
  const importsHoldings = selectedSheets.includes("holdings");
  const importsTransactions = selectedSheets.includes("transactions");

  const lines = [
    {
      key: "accounts",
      label: copy.confirm.counts.accounts,
      value: preview.accounts,
    },
    {
      key: "holdings",
      label: copy.confirm.counts.holdings,
      value: preview.holdings,
    },
    {
      key: "transactions",
      label: copy.confirm.counts.transactions,
      value: preview.transactions,
    },
    {
      key: "closed",
      label: copy.confirm.counts.closed,
      value: preview.closedPositions,
    },
    {
      key: "dividends",
      label: copy.confirm.counts.dividends,
      value: preview.dividends,
    },
    {
      key: "budget",
      label: copy.confirm.counts.budget,
      value: preview.budgetEntries,
    },
    { key: "aum", label: copy.confirm.counts.aum, value: preview.aumSnapshots },
    {
      key: "momentum",
      label: copy.confirm.counts.momentum,
      value: preview.momentumSignals,
    },
  ].filter((line) => selectedSheets.includes(line.key as ImportSheetKey));

  const hasAcknowledgments = importsHoldings || needsWarningAck;
  const targetAccount = importsTransactions
    ? soleMappedImportAccount(transactionAccountMapping, existingAccounts)
    : null;
  const focus = importsTransactions
    ? transactionImportFocus(preview.rowManifest, targetAccount?.id ?? null)
    : null;
  const targetLabel = targetAccount
    ? importAccountOptionLabel(targetAccount)
    : null;
  const targetHeadline = !importsTransactions
    ? null
    : !targetLabel
      ? copy.transactionAccounts.confirmChooseDepot
      : focus?.newCount === 0
        ? copy.transactionAccounts.confirmNoNew(targetLabel)
        : focus?.newCount === 1
          ? copy.transactionAccounts.confirmTargetOne(targetLabel)
          : focus?.newCount != null
            ? copy.transactionAccounts.confirmTarget(
                focus.newCount,
                targetLabel,
              )
            : null;
  const onDepotCount =
    targetAccount && focus?.duplicateCount != null
      ? focus.duplicateCount
      : null;
  const newOnDepot =
    targetAccount && focus?.newCount != null ? focus.newCount : null;
  const previewMatchesDepot =
    onDepotCount != null && onDepotCount === existingDupes;
  const showDuplicateRecap =
    importsTransactions &&
    onDepotCount != null &&
    newOnDepot != null &&
    (onDepotCount > 0 || workbookDupes > 0);
  const duplicateRecap =
    onDepotCount != null && newOnDepot != null
      ? [
          copy.confirm.duplicatesSummary(onDepotCount, newOnDepot),
          workbookDupes > 0
            ? copy.confirm.duplicatesWorkbook(workbookDupes)
            : null,
        ]
          .filter((part): part is string => Boolean(part))
          .join(" · ")
      : "";
  const rowReviewQuiet =
    suspiciousCount === 0 && skippedCount === 0 && (onDepotCount ?? 0) === 0;
  const workbookKeys = preview.transactionAccountKeys ?? [];
  const summaryAccountLabels = [
    ...workbookKeys,
    targetAccount?.name ?? "",
    targetLabel ?? "",
  ];
  const newRowEntries =
    targetAccount && preview.rowManifest
      ? preview.rowManifest
          .filter((entry) => isNewImportRowForAccount(entry, targetAccount.id))
          .map((entry) => ({
            ...entry,
            summary: summaryWithoutWorkbookAccount(
              entry.summary,
              summaryAccountLabels,
            ),
          }))
      : [];
  // Rows skipped as already on the depot: name each one (own ticker + reason)
  // instead of leaving only the "known instruments" line.
  const skippedRowEntries =
    targetAccount && preview.rowManifest
      ? preview.rowManifest
          .map((entry) => rowViewForAccount(entry, targetAccount.id))
          .filter((entry) => entry.status === "skipped")
          .map((entry) => ({
            ...entry,
            summary: summaryWithoutWorkbookAccount(
              entry.summary,
              summaryAccountLabels,
            ),
          }))
      : [];
  const onInstrumentMappingChange = importsTransactions
    ? onTransactionInstrumentMappingChange
    : undefined;
  const instrumentFocus = onInstrumentMappingChange
    ? focusInstrumentMapProposals({
        proposals: instrumentMapProposals,
        entries: preview.rowManifest,
        accountId: targetAccount?.id ?? null,
      })
    : null;

  return (
    <div className="space-y-5">
      <h2 className="sr-only">{copy.confirm.impactTitle}</h2>
      {targetHeadline ? (
        <p className="text-base font-semibold tracking-tight text-foreground text-pretty">
          {targetHeadline}
        </p>
      ) : null}

      {importsTransactions &&
      (preview.transactionAccountKeys?.length ?? 0) > 0 ? (
        <ImportTransactionAccountMap
          accountKeys={preview.transactionAccountKeys ?? []}
          accountCounts={preview.transactionAccountCounts}
          accounts={existingAccounts}
          mapping={transactionAccountMapping}
          onMappingChange={onTransactionAccountMappingChange}
          sourceAccount={preview.sourceAccount}
        />
      ) : null}

      <section className="space-y-2">
        {!isSheet ? (
          <p className="captain-type-meta text-muted-foreground text-pretty">
            {copy.confirm.impactDescription(
              preview.fileName ?? copy.wizard.defaultWorkbookFilename,
              selectedSheets.length,
            )}
          </p>
        ) : null}

        {showDuplicateRecap ? (
          <p className="flex flex-wrap items-center gap-1 text-sm text-foreground">
            <span>{duplicateRecap}</span>
            <CaptainInfoTip
              text={copy.confirm.duplicatesSuffix}
              ariaLabel={copy.confirm.duplicatesTitle}
            />
          </p>
        ) : null}

        {manualDuplicateCount > 0 && previewMatchesDepot ? (
          <p className="captain-type-meta text-[var(--captain-gold)]">
            {copy.confirm.manualDuplicates(manualDuplicateCount)}
            {copy.confirm.manualDuplicatesSuffix}
          </p>
        ) : null}

        {lines.length > 1 ? (
          <ul className="flex flex-wrap gap-2">
            {lines.map((line) => (
              <li
                key={line.label}
                className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border/50 px-3 py-2 text-sm"
              >
                <span className="text-muted-foreground">{line.label}</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {line.value}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {preview.totalAum != null ? (
          <p className="font-mono text-sm tabular-nums text-[var(--captain-gold)]">
            {copy.confirm.estAum(money(preview.totalAum))}
          </p>
        ) : null}
      </section>

      {instrumentFocus &&
      onInstrumentMappingChange &&
      (instrumentFocus.decide.length > 0 ||
        instrumentFocus.known.length > 0) ? (
        <ImportInstrumentMap
          proposals={instrumentFocus.decide}
          known={instrumentFocus.known}
          mapping={transactionInstrumentMapping}
          onMappingChange={onInstrumentMappingChange}
          tickerOptions={instrumentTickerOptions}
          compact={isSheet}
        />
      ) : null}

      {newRowEntries.length > 0 && suspiciousCount === 0 ? (
        <section className="space-y-3 border-t border-border/40 pt-5">
          <p className="text-base font-semibold tracking-tight text-foreground sm:text-sm">
            {copy.instrumentMap.tradeCount(newRowEntries.length)}
          </p>
          <ImportRowReview
            key={targetAccount?.id ?? "new-rows"}
            entries={newRowEntries}
            selectedSheets={selectedSheets}
            instrumentMapping={transactionInstrumentMapping}
            compact
            layout="lines"
            focusAccountId={targetAccount?.id ?? null}
          />
        </section>
      ) : null}

      {skippedRowEntries.length > 0 && !showAllRows ? (
        <section
          className="space-y-3 border-t border-border/40 pt-5"
          data-testid="import-skipped-rows"
        >
          <p className="text-base font-semibold tracking-tight text-foreground sm:text-sm">
            {copy.rowReview.stats.skipped(skippedRowEntries.length)}
          </p>
          <ImportRowReview
            key={`skipped-${targetAccount?.id ?? "rows"}`}
            entries={skippedRowEntries}
            selectedSheets={selectedSheets}
            instrumentMapping={transactionInstrumentMapping}
            compact
          />
        </section>
      ) : null}

      {preview.rowManifest && preview.rowManifest.length > 0 ? (
        <section className="space-y-3 border-t border-border/40 pt-5">
          {suspiciousCount > 0 ? (
            <div className="space-y-1">
              <p className="text-sm font-semibold tracking-tight">
                {copy.confirm.rowReviewTitle}
              </p>
              {!rowReviewQuiet ? (
                <p className="captain-type-meta text-muted-foreground">
                  {copy.confirm.rowReviewDescription}
                </p>
              ) : null}
              <p className="captain-type-meta font-medium text-[var(--captain-gold)]">
                {copy.confirm.suspiciousRows(suspiciousCount)}
              </p>
            </div>
          ) : (
            <button
              type="button"
              className="captain-focus-ring captain-touch text-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              aria-expanded={showAllRows}
              onClick={() => setShowAllRows((open) => !open)}
            >
              {showAllRows
                ? copy.transactionAccounts.hideFileRows
                : copy.transactionAccounts.showFileRows}
            </button>
          )}
          {suspiciousCount > 0 || showAllRows ? (
            <ImportRowReview
              key={targetAccount?.id ?? "file-rows"}
              entries={preview.rowManifest}
              stats={preview.rowManifestStats}
              selectedSheets={selectedSheets}
              instrumentMapping={transactionInstrumentMapping}
              compact={isSheet}
              focusAccountId={targetAccount?.id ?? null}
            />
          ) : null}
        </section>
      ) : null}

      {importsHoldings && !isSheet ? (
        <div className="space-y-1 border-t border-border/40 pt-5">
          <p className="text-sm font-medium text-foreground">
            {copy.confirm.holdingsSyncTitle}
          </p>
          <p className="captain-type-meta text-muted-foreground">
            {copy.notices.holdingsSync}
          </p>
        </div>
      ) : null}

      {hasAcknowledgments ? (
        <div
          className={cn(
            "space-y-3 border-t border-border/40 pt-5",
            importsHoldings && isSheet && "space-y-3",
          )}
        >
          {importsHoldings ? (
            <div className="flex items-start gap-3">
              <input
                id="import-holdings-sync"
                type="checkbox"
                checked={acknowledgeHoldingsSync}
                onChange={(e) => onHoldingsSyncChange(e.target.checked)}
                className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
              />
              <Label
                htmlFor="import-holdings-sync"
                className="cursor-pointer text-sm leading-relaxed"
              >
                {copy.confirm.holdingsAck}
              </Label>
            </div>
          ) : null}

          {needsWarningAck ? (
            <div
              className={cn(
                "flex items-start gap-3",
                importsHoldings && "border-t border-border/40 pt-3",
              )}
            >
              <input
                id="import-warnings-ack"
                type="checkbox"
                checked={acknowledgeWarnings}
                onChange={(e) => onWarningsChange(e.target.checked)}
                className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)]"
              />
              <Label
                htmlFor="import-warnings-ack"
                className="cursor-pointer text-sm leading-relaxed"
              >
                <span className="inline-flex items-center gap-1.5 font-medium text-[var(--captain-gold)]">
                  <AlertTriangle className="size-3.5 shrink-0" aria-hidden />
                  {copy.confirm.warningsAck(preview.summary.warnings)}
                </span>
              </Label>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
