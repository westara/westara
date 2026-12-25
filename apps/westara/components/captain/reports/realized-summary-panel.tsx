"use client";

import { FileSpreadsheet, Plus } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { Illustration } from "@/components/captain/illustration";
import { KpiCard } from "@/components/captain/kpi-card";
import { MobileListCard } from "@/components/captain/mobile-list-card";
import { PnlBarCell } from "@/components/captain/pnl-bar-cell";
import { useRegisterReportsExport } from "@/components/captain/reports/reports-export-host";
import { ReportsKpiStrip } from "@/components/captain/reports-kpi-strip";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import { usePnlVisualBarsEnabled } from "@/hooks/use-session-preferences";
import { downloadCsv, realizedYearsToCsv } from "@/lib/captain/core/csv-export";
import { formatSignedPct } from "@/lib/captain/core/formatters";
import { computeMaxAbsPnl } from "@/lib/captain/core/pnl-bar-shared";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_EMPTY_BTN_OUTLINE,
} from "@/lib/captain/core/ui-classes-shared";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import {
  buildLogbookFilterHref,
  LOGBOOK_REALIZED_EXIT_TYPE_FILTERS,
} from "@/lib/captain/reports/logbook-table-shared";
import { realizedReportPdfLabelsFromCopy } from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import { reportPdfToastForResult } from "@/lib/captain/reports/pdf/report-pdf-ui-shared";
import { exportRealizedReportPdf } from "@/lib/captain/reports/realized-report-pdf";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";
import { realizedSummariesToChartSeries } from "@/lib/captain/reports/realized-report-shared";

const RealizedPnlChart = dynamic(
  () =>
    import("@/components/captain/realized-pnl-chart").then(
      (mod) => mod.RealizedPnlChart,
    ),
  { ssr: false },
);

import {
  REPORTS_CHART_PANEL_CLASS,
  REPORTS_KPI_CARD_CLASS,
  REPORTS_MOBILE_ITEM_CLASS,
  REPORTS_MOBILE_LIST_CLASS,
  REPORTS_MOBILE_ROW_CLASS,
  REPORTS_ROW_BASE_CLASS,
  REPORTS_SUMMARY_TABLE_SHELL_CLASS,
} from "@/lib/captain/reports/reports-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type RealizedSummaryPanelProps = {
  years: RealizedYearSummary[];
  totals: RealizedReportTotals;
};

function pnlClass(value: number) {
  return fleetPnlClass(value) ?? undefined;
}

function pctClass(value: number | null) {
  if (value == null || value === 0) return undefined;
  return value > 0
    ? "text-[var(--captain-gold)]"
    : "text-[var(--captain-crimson)]";
}

export function RealizedSummaryPanel({
  years,
  totals,
}: RealizedSummaryPanelProps) {
  const copy = useReportsCopy();
  const { locale } = useCaptainLocale();
  const { signedCompact, formatLocale } = useFormatBaseMoney();
  const [pnlBarsEnabled] = usePnlVisualBarsEnabled();
  const [exportingPdf, setExportingPdf] = useState(false);
  const pdfLabels = useMemo(() => {
    const base = realizedReportPdfLabelsFromCopy(copy);
    return {
      ...base,
      ytdGross: copy.realized.kpi.ytdGross(totals.ytdYear),
      ytdNet: copy.realized.kpi.ytdNet(totals.ytdYear),
    };
  }, [copy, totals.ytdYear]);
  const maxGrossPnlAbs = useMemo(
    () => computeMaxAbsPnl(years.map((row) => row.totalGrossPnl)),
    [years],
  );
  const maxNetPnlAbs = useMemo(
    () => computeMaxAbsPnl(years.map((row) => row.totalNetPnl)),
    [years],
  );
  const chartSeries = useMemo(
    () => realizedSummariesToChartSeries(years),
    [years],
  );

  const exportCsv = useCallback(() => {
    if (years.length === 0) {
      toast.error(copy.realized.toasts.nothingToExport);
      return;
    }
    downloadCsv(
      "realized-pnl.csv",
      realizedYearsToCsv(
        years.map((row) => ({
          year: row.year,
          sells: row.count,
          winners: row.winners,
          losers: row.losers,
          totalGrossPnl: row.totalGrossPnl,
          totalNetPnl: row.totalNetPnl,
          grossPct: row.grossPct,
          netPct: row.netPct,
          avgHoldingDays: row.avgHoldingDays,
        })),
      ),
    );
    toast.success(copy.realized.toasts.exported(years.length));
  }, [copy.realized.toasts, years]);

  const exportPdf = useCallback(async () => {
    if (years.length === 0) {
      toast.error(copy.realized.toasts.nothingToExport);
      return;
    }
    await withBusy(setExportingPdf, async () => {
      try {
        const result = await exportRealizedReportPdf({
          years,
          totals,
          locale,
          labels: pdfLabels,
        });
        const toastMsg = reportPdfToastForResult(result, {
          nothingToExport: copy.realized.toasts.nothingToExport,
          pdfDownloaded: copy.realized.toasts.pdfDownloaded,
          pdfFailed: copy.realized.toasts.pdfFailed,
        });
        if (toastMsg.type === "success") toast.success(toastMsg.message);
        else toast.error(toastMsg.message);
      } catch {
        toast.error(copy.realized.toasts.pdfFailed);
      }
    });
  }, [copy.realized.toasts, locale, pdfLabels, totals, years]);

  useRegisterReportsExport({
    testIdPrefix: "realized",
    menuAria: copy.realized.exportAria,
    exportingPdf,
    exportEnabled: years.length > 0,
    onExportCsv: exportCsv,
    onExportPdf: () => {
      void exportPdf();
    },
  });

  if (!years.length) {
    return (
      <CaptainEmptyState
        picture={<Illustration name="no-reports" />}
        title={copy.realized.empty.title}
        description={copy.realized.empty.description}
      >
        <Button
          variant="gold"
          className={CAPTAIN_EMPTY_BTN_GOLD}
          render={<Link href="/import" />}
        >
          <FileSpreadsheet className="size-3.5" aria-hidden />
          {copy.realized.empty.importLink}
        </Button>
        <Button
          variant="outline"
          className={CAPTAIN_EMPTY_BTN_OUTLINE}
          render={<Link href="/log" />}
        >
          <Plus className="size-3.5" aria-hidden />
          {copy.realized.empty.logbookLink}
        </Button>
      </CaptainEmptyState>
    );
  }

  return (
    <div className="reports-toolbar-table-stack">
      <div className={REPORTS_CHART_PANEL_CLASS}>
        <RealizedPnlChart series={chartSeries} />
      </div>

      <ReportsKpiStrip
        storageKey="realized-report-kpi-expanded"
        ariaLabel={copy.realized.kpiAria}
        summary={
          <div className="grid min-w-0 grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-6">
            <SummaryCell
              label={copy.realized.kpi.ytdNet(totals.ytdYear)}
              value={signedCompact(totals.ytdNetPnl)}
              aside={formatSignedPct(totals.ytdNetPct, formatLocale)}
              valueClassName={pnlClass(totals.ytdNetPnl)}
            />
            <SummaryCell
              label={copy.realized.kpi.allTimeNet}
              value={signedCompact(totals.allTimeNetPnl)}
              aside={formatSignedPct(totals.allTimeNetPct, formatLocale)}
              valueClassName={pnlClass(totals.allTimeNetPnl)}
            />
            <SummaryCell
              label={copy.realized.kpi.sells}
              value={String(totals.sellCount)}
            />
            <SummaryCell
              label={copy.realized.kpi.years}
              value={String(years.length)}
            />
          </div>
        }
      >
        <div className="captain-kpi-scroll sm:grid-cols-2 sm:gap-3">
          <KpiCard
            label={copy.realized.kpi.allTimeGross}
            value={signedCompact(totals.allTimeGrossPnl)}
            hint={formatSignedPct(totals.allTimeGrossPct, formatLocale)}
            labelHelp={copy.realized.kpi.allTimeGrossHint}
            valueClassName={pnlClass(totals.allTimeGrossPnl)}
            density="bridge"
            className={REPORTS_KPI_CARD_CLASS}
          />
          <KpiCard
            label={copy.realized.kpi.ytdGross(totals.ytdYear)}
            value={signedCompact(totals.ytdGrossPnl)}
            hint={formatSignedPct(totals.ytdGrossPct, formatLocale)}
            labelHelp={copy.realized.kpi.ytdGrossHint}
            valueClassName={pnlClass(totals.ytdGrossPnl)}
            density="bridge"
            className={REPORTS_KPI_CARD_CLASS}
          />
        </div>
      </ReportsKpiStrip>

      <ul className={REPORTS_MOBILE_LIST_CLASS}>
        {years.map((row) => (
          <li key={row.year}>
            <RealizedYearMobileCard row={row} ytdYear={totals.ytdYear} />
          </li>
        ))}
      </ul>

      <div
        className={cn(
          REPORTS_SUMMARY_TABLE_SHELL_CLASS,
          "captain-desktop-only",
        )}
      >
        <table className="w-full min-w-[52rem] text-sm">
          <thead>
            <tr className="text-left captain-type-label text-muted-foreground">
              <th className="px-4 py-3">{copy.realized.summary.year}</th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.sells}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.winLoss}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.grossPnl}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.grossPct}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.netPnl}
              </th>
              <th className="px-4 py-3 text-right">
                {copy.realized.summary.netPct}
              </th>
              <th className="hidden px-4 py-3 text-right lg:table-cell">
                {copy.realized.summary.avgHold}
              </th>
            </tr>
          </thead>
          <tbody>
            {years.map((row) => (
              <tr key={row.year} className={REPORTS_ROW_BASE_CLASS}>
                <td className="px-4 py-3 font-[family-name:var(--font-captain-display)] font-semibold">
                  <Link
                    href={buildLogbookFilterHref({
                      yearFilters: [row.year],
                      typeFilters: [...LOGBOOK_REALIZED_EXIT_TYPE_FILTERS],
                    })}
                    className="text-[var(--captain-gold)] underline-offset-2 hover:underline"
                    aria-label={copy.realized.summary.yearLogbookAria(row.year)}
                  >
                    {row.year}
                  </Link>
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums">
                  {row.count}
                </td>
                <td className="px-4 py-3 text-right font-mono tabular-nums text-muted-foreground">
                  {row.winners}/{row.losers}
                </td>
                <td className="min-w-[9.25rem] px-4 py-3">
                  <div className="flex justify-end">
                    <PnlBarCell
                      value={row.totalGrossPnl}
                      maxAbs={maxGrossPnlAbs}
                      enabled={pnlBarsEnabled}
                      variant="detailed"
                      label={copy.realized.pnlBar.yearGross}
                    />
                  </div>
                </td>
                <td
                  className={cn(
                    "px-4 py-3 text-right font-mono text-sm tabular-nums",
                    pctClass(row.grossPct),
                  )}
                >
                  {formatSignedPct(row.grossPct, formatLocale)}
                </td>
                <td className="min-w-[9.25rem] px-4 py-3">
                  <div className="flex justify-end">
                    <PnlBarCell
                      value={row.totalNetPnl}
                      maxAbs={maxNetPnlAbs}
                      enabled={pnlBarsEnabled}
                      variant="detailed"
                      label={copy.realized.pnlBar.yearNet}
                    />
                  </div>
                </td>
                <td
                  className={cn(
                    "px-4 py-3 text-right font-mono text-sm tabular-nums",
                    pctClass(row.netPct),
                  )}
                >
                  {formatSignedPct(row.netPct, formatLocale)}
                </td>
                <td className="hidden px-4 py-3 text-right font-mono tabular-nums text-muted-foreground lg:table-cell">
                  {row.avgHoldingDays != null
                    ? copy.common.holdDays(Math.round(row.avgHoldingDays))
                    : "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function RealizedYearMobileCard({
  row,
  ytdYear,
}: {
  row: RealizedYearSummary;
  ytdYear: number;
}) {
  const copy = useReportsCopy();
  const { signedCompact, formatLocale } = useFormatBaseMoney();
  const href = buildLogbookFilterHref({
    yearFilters: [row.year],
    typeFilters: [...LOGBOOK_REALIZED_EXIT_TYPE_FILTERS],
  });
  const hold =
    row.avgHoldingDays != null
      ? copy.common.holdDays(Math.round(row.avgHoldingDays))
      : "—";

  return (
    <MobileListCard className={REPORTS_MOBILE_ITEM_CLASS}>
      <Link
        href={href}
        aria-label={copy.realized.summary.yearLogbookAria(row.year)}
        className={REPORTS_MOBILE_ROW_CLASS}
      >
        <span className="flex items-baseline gap-2">
          <span className="text-base font-semibold tabular-nums">
            {row.year}
          </span>
          {row.year === ytdYear ? (
            <span className="captain-type-meta text-muted-foreground">
              {copy.realized.mobile.ytdBadge}
            </span>
          ) : null}
          <span
            className={cn(
              "ml-auto shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums",
              pnlClass(row.totalNetPnl),
            )}
          >
            <FormattedNumericText text={signedCompact(row.totalNetPnl)} />
          </span>
          <span
            className={cn(
              "shrink-0 whitespace-nowrap font-mono text-base font-medium tabular-nums",
              pctClass(row.netPct),
            )}
          >
            <FormattedNumericText
              text={formatSignedPct(row.netPct, formatLocale)}
            />
          </span>
        </span>
        <span className="captain-type-meta mt-0.5 block text-pretty text-muted-foreground">
          {copy.realized.summary.sells} {row.count}
          {" · "}
          {copy.realized.summary.winLoss} {row.winners}/{row.losers}
          {" · "}
          {copy.realized.summary.avgHold}{" "}
          <span className="font-mono tabular-nums">
            <FormattedNumericText text={hold} />
          </span>
          {" · "}
          {copy.realized.summary.grossPnl}{" "}
          <span
            className={cn(
              "font-mono tabular-nums",
              pnlClass(row.totalGrossPnl),
            )}
          >
            <FormattedNumericText text={signedCompact(row.totalGrossPnl)} />
          </span>
        </span>
      </Link>
    </MobileListCard>
  );
}

function SummaryCell({
  label,
  value,
  aside,
  valueClassName,
}: {
  label: string;
  value: string;
  /** Same-fact companion, such as net %. Shares the value color. */
  aside?: string;
  valueClassName?: string;
}) {
  const titled = aside ? `${value} ${aside}` : value;
  return (
    <div className="min-w-0">
      <p className="captain-type-label text-pretty text-muted-foreground sm:truncate">
        {label}
      </p>
      <p
        className={cn(
          "mt-1 flex flex-wrap items-baseline gap-x-1.5 font-mono text-base font-semibold tabular-nums text-foreground",
          valueClassName,
        )}
        title={titled}
      >
        <span className="whitespace-nowrap">
          <FormattedNumericText text={value} />
        </span>
        {aside ? (
          <span className="whitespace-nowrap">
            <FormattedNumericText text={aside} />
          </span>
        ) : null}
      </p>
    </div>
  );
}
