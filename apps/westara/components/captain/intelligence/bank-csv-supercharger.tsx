"use client";

import { useEffect } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { BankCsvInsightsPanel } from "@/components/captain/intelligence/bank-csv-insights-panel";
import { BankCsvReviewTable } from "@/components/captain/intelligence/bank-csv-review-table";
import {
  BankCsvAccountDestination,
  BankCsvSaveCta,
  BankCsvSaveOptionsPanel,
} from "@/components/captain/intelligence/bank-csv-save-panel";
import { BankCsvStaleCashDialog } from "@/components/captain/intelligence/bank-csv-stale-cash-dialog";
import { BankCsvUploadPanel } from "@/components/captain/intelligence/bank-csv-upload-panel";
import { BankImportSavedPanel } from "@/components/captain/intelligence/bank-import-saved-panel";
import { PlanUpgradeRescueCard } from "@/components/captain/plan-upgrade-rescue-card";
import {
  type UseBankCsvImportOptions,
  useBankCsvImport,
} from "@/hooks/use-bank-csv-import";

export type BankCsvSuperchargerProps = UseBankCsvImportOptions & {
  /** Skip outer card chrome when nested in Budget AI page */
  embedded?: boolean;
  /** Leaves the sheet from its last page. */
  onClose?: () => void;
  /** After the save: a balance was typed, or contracts were found. */
  onBalanceSaved?: () => void;
  /** Chosen file name, for the sheet header. */
  onSourceFileName?: (name: string | null) => void;
};

export function BankCsvSupercharger({
  embedded = false,
  onSourceFileName,
  onClose,
  onBalanceSaved,
  ...importOptions
}: BankCsvSuperchargerProps) {
  const inModal = importOptions.inModal === true;
  const { fileRef, ...imp } = useBankCsvImport({
    ...importOptions,
    onContractsFound: onBalanceSaved,
  });
  useEffect(() => {
    onSourceFileName?.(imp.sourceFileName);
  }, [imp.sourceFileName, onSourceFileName]);
  const { copy } = imp;

  const rootClass = embedded
    ? inModal
      ? "space-y-4"
      : "fleet-command-panel space-y-5 rounded-xl border border-card-line/70 bg-card p-4 shadow-sm sm:p-5"
    : "space-y-4 rounded-xl border border-card-line/70 bg-card p-4 shadow-sm";

  // Once saved, the import is over: only the result is left on screen.
  if (imp.savedImport) {
    return (
      <div className={rootClass}>
        <BankImportSavedPanel
          imp={imp}
          saved={imp.savedImport}
          onClose={onClose}
          onChromeChange={importOptions.onModalSaveChromeChange}
          onBalanceSaved={onBalanceSaved}
        />
      </div>
    );
  }

  const panelTitle = embedded ? copy.embeddedTitle : copy.title;
  const panelHint = embedded ? copy.embeddedHint : copy.subtitle;
  const panelHintAria = embedded ? copy.embeddedHintAria : copy.subtitleAria;

  return (
    <div className={rootClass}>
      {!inModal && (
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex min-w-0 items-center gap-1">
            <h2 className="font-[family-name:var(--font-captain-display)] text-base font-medium tracking-tight text-pretty text-foreground">
              {panelTitle}
            </h2>
            <CaptainInfoTip text={panelHint} ariaLabel={panelHintAria} />
          </div>
          {imp.sourceFileName ? (
            <p
              className="truncate captain-type-meta text-foreground/80"
              title={imp.sourceFileName}
            >
              {imp.sourceFileName}
            </p>
          ) : null}
          {imp.lastImportLabel && (
            <p className="captain-type-meta text-muted-foreground">
              {imp.lastImportLabel}
            </p>
          )}
        </div>
      )}

      <input
        ref={fileRef}
        type="file"
        multiple
        accept=".csv,.txt,.xml,.zip"
        aria-label={copy.uploadAria}
        className="sr-only"
        onChange={(e) => {
          const picked = Array.from(e.target.files ?? []);
          // Same file again must count as a new choice.
          e.target.value = "";
          if (picked.length > 0) void imp.handleFiles(picked);
        }}
      />

      {imp.budgetRescue ? (
        <PlanUpgradeRescueCard
          panel={imp.budgetRescue}
          onDismiss={() => imp.setBudgetRescue(null)}
        />
      ) : null}

      <BankCsvUploadPanel
        imp={imp}
        inModal={inModal}
        showStepLabel={!inModal && !imp.result && !imp.parseSummary}
        destination={
          imp.result && imp.parseSummary && !imp.readProblems ? (
            <BankCsvAccountDestination imp={imp} />
          ) : null
        }
      />

      {imp.result && !imp.parseSummary ? (
        <BankCsvAccountDestination imp={imp} />
      ) : null}

      {imp.result ? (
        <div className="space-y-4">
          <BankCsvSaveOptionsPanel imp={imp} />
          <div className="space-y-4 border-t border-border/50 pt-4">
            <BankCsvReviewTable imp={imp} inModal={inModal} />
            <BankCsvInsightsPanel
              open={imp.insightsOpen}
              onOpenChange={imp.setInsightsOpen}
              result={imp.result}
              copy={copy}
              formatLocale={imp.formatLocale}
              categoryLabel={imp.categoryLabel}
              pieData={imp.pieData ?? null}
              waterfallData={imp.waterfallData}
              chartConfig={imp.chartConfig}
              inModal={inModal}
              deeperLoading={imp.deeperLoading}
              showDeeper={Boolean(
                imp.onOpenScenarios ||
                  imp.onDeeperAnalysisStart ||
                  imp.onDeeperAnalysis,
              )}
              onAskDeeper={() => void imp.askDeeperAnalysis()}
            />
            {!inModal ? <BankCsvSaveCta imp={imp} /> : null}
          </div>
        </div>
      ) : null}

      <BankCsvStaleCashDialog confirm={imp.staleCashConfirm} />
    </div>
  );
}
