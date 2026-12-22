"use client";

import {
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Layers,
  LayoutDashboard,
  NotebookText,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useImportCopy } from "@/hooks/use-import-copy";

import type {
  ImportPersistResult,
  ImportPreview,
} from "@/lib/captain/core/types";
import { refreshFleetPrices } from "@/lib/captain/fleet/fleet-actions";
import type { YearEndAumImportResult } from "@/lib/captain/reports/year-end-aum-import-shared";
import {
  buildPortfolioImportResultModel,
  captainResultLiveRole,
  portfolioImportResultInputFromPersist,
} from "@/lib/captain/toast/captain-result-toast-shared";
import { useReportsAccess } from "@/providers/captain-reports-access";

type ImportSuccessPanelProps = {
  preview: ImportPreview;
  persist: ImportPersistResult;
  message?: string | null;
  yearEndResult?: YearEndAumImportResult | null;
  /** Day-0 handoff: gold CTA → Overview (matches auto-redirect after import). */
  fromOnboarding?: boolean;
};

export function ImportSuccessPanel({
  preview,
  persist,
  message,
  yearEndResult,
  fromOnboarding = false,
}: ImportSuccessPanelProps) {
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const reportsAllowed = useReportsAccess();
  const copy = useImportCopy();
  const { counts } = persist;
  const combinedImport = yearEndResult != null;
  const model = useMemo(
    () =>
      buildPortfolioImportResultModel(
        portfolioImportResultInputFromPersist(
          persist,
          formatLocale,
          yearEndResult,
        ),
        copy.portfolioResult,
      ),
    [copy.portfolioResult, formatLocale, persist, yearEndResult],
  );

  const duplicatesSkipped = counts.transactionsSkipped;
  const importedCount = counts.transactions;
  const duplicateFactLabel = copy.portfolioResult.skippedLabel(
    counts.transactionsSkipped,
  );
  const skipFacts = (model.facts ?? []).filter(
    (fact) => fact.tone === "warn" && fact.label !== duplicateFactLabel,
  );
  const errorRows =
    model.tone === "error"
      ? [
          ...(model.hero
            ? [{ label: model.hero.label, value: model.hero.figure }]
            : []),
          ...(model.support && typeof model.support !== "string"
            ? [{ label: model.support.label, value: model.support.figure }]
            : []),
          ...(model.facts ?? []).map((fact) => ({
            label: fact.label,
            value: fact.value,
          })),
        ]
      : [];
  const stats =
    model.tone === "error"
      ? errorRows
      : [
          {
            label: copy.success.stats.transactionsImported,
            value: `+${copy.formatCount(importedCount)}`,
          },
          {
            label: copy.success.stats.duplicatesSkipped,
            value: copy.formatCount(duplicatesSkipped),
          },
          { label: copy.success.stats.accounts, value: counts.accounts },
          { label: copy.success.stats.holdingsTab, value: counts.holdings },
          ...skipFacts.map((fact) => ({
            label: fact.label,
            value: fact.value,
          })),
        ];
  const headline =
    model.tone === "error"
      ? model.title
      : combinedImport
        ? copy.success.importComplete
        : copy.success.logbookImported;
  const detail =
    model.tone === "success"
      ? (message ??
        (combinedImport
          ? copy.success.combinedMessage
          : copy.success.logbookMessage))
      : (message ?? null);
  const MarkIcon = model.tone === "success" ? CheckCircle2 : CircleAlert;
  const markClass =
    model.tone === "error"
      ? "text-destructive"
      : model.tone === "warning"
        ? "text-[var(--captain-gold)]"
        : "text-[var(--captain-positive-text)]";

  const primaryHref = fromOnboarding ? "/bridge" : "/log";
  const primaryLabel = fromOnboarding
    ? copy.success.openBridge
    : copy.success.viewLogbook;
  const PrimaryIcon = fromOnboarding ? LayoutDashboard : NotebookText;

  return (
    <div className="space-y-5">
      <div
        className="rounded-xl border border-border/50 bg-card/30 p-5 sm:p-6"
        role={captainResultLiveRole(model.tone)}
      >
        <div className="flex items-start gap-3">
          <MarkIcon
            className={`mt-0.5 size-7 shrink-0 ${markClass}`}
            aria-hidden
          />
          <div className="min-w-0">
            <p className="text-lg font-semibold tracking-tight text-pretty">
              {headline}
            </p>
            {detail ? (
              <p className="mt-1 captain-type-meta text-muted-foreground text-pretty">
                {detail}
              </p>
            ) : null}
            {model.tone !== "error" || persist.totalAum > 0 ? (
              <p className="mt-2 font-mono text-sm tabular-nums text-[var(--captain-gold)]">
                {copy.success.aumUpdated(money(persist.totalAum))}
              </p>
            ) : null}
          </div>
        </div>

        {stats.length > 0 ? (
          <ul className="mt-5 grid gap-2 sm:grid-cols-2">
            {stats.map((stat) => (
              <li
                key={stat.label}
                className="flex items-center justify-between gap-3 rounded-lg border border-border/45 bg-muted/10 px-3 py-2.5"
              >
                <span className="captain-type-meta text-muted-foreground">
                  {stat.label}
                </span>
                <span className="font-mono text-sm tabular-nums">
                  {stat.value}
                </span>
              </li>
            ))}
          </ul>
        ) : null}

        {counts.holdingsRemoved > 0 ? (
          <p className="mt-3 captain-type-meta text-muted-foreground">
            {copy.success.stalePositionsRemoved(counts.holdingsRemoved)}
          </p>
        ) : null}

        {yearEndResult ? (
          <div className="mt-4 rounded-lg border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/[0.04] px-3 py-2.5">
            <p className="text-sm font-medium text-[var(--captain-gold)]">
              {copy.success.yearEndTitle}
            </p>
            <p className="mt-1 captain-type-meta text-muted-foreground">
              {copy.success.yearEndSummary(
                yearEndResult.imported,
                yearEndResult.updated,
                yearEndResult.skipped,
              )}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          variant="gold"
          className="captain-focus-ring captain-touch h-11 gap-2 sm:h-10"
          render={<Link href={primaryHref} />}
        >
          <PrimaryIcon className="size-4" aria-hidden />
          {primaryLabel}
          <ArrowRight className="size-4" aria-hidden />
        </Button>
        {fromOnboarding ? (
          <Button
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            render={<Link href="/log" />}
          >
            <NotebookText className="size-4" aria-hidden />
            {copy.success.viewLogbook}
          </Button>
        ) : (
          <Button
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            render={<Link href="/bridge" />}
          >
            <LayoutDashboard className="size-4" aria-hidden />
            {copy.success.openBridge}
          </Button>
        )}
        <Button
          variant="outline"
          className="captain-touch h-11 sm:h-10"
          render={<Link href="/fleet" />}
        >
          <Layers className="size-4" aria-hidden />
          {copy.success.viewFleet}
        </Button>
        {yearEndResult && reportsAllowed ? (
          <Button
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            render={<Link href="/reports/aum" />}
          >
            {copy.success.yearEndAum}
          </Button>
        ) : null}
        <Button
          variant="outline"
          className="captain-touch h-11 gap-1.5 sm:h-10"
          onClick={() => void refreshFleetPrices(router)}
        >
          <RefreshCw className="size-4" aria-hidden />
          {copy.success.refreshPrices}
        </Button>
      </div>

      <p className="captain-type-meta text-muted-foreground">
        {copy.success.footer(preview.fileName ?? copy.success.defaultFilename)}
      </p>
    </div>
  );
}
