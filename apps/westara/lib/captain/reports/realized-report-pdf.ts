/** Client-safe realized P&L PDF report. */

import {
  drawDivergingBars,
  drawRankBars,
  drawSignedColumns,
  drawTrendChart,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
  drawChartPair,
  drawHero,
  drawHighlights,
  drawKpiStrip,
  drawTable,
  drawVerdict,
  type PdfChartArea,
  type PdfTableCell,
  pdfToneOf,
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import { loadReportPdfCopy } from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  createPdfFormat,
  realizedInsights,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import { pdfSeriesFill } from "@/lib/captain/reports/pdf/design/pdf-tokens";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_MISSING,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type {
  RealizedReportTotals,
  RealizedYearSummary,
} from "@/lib/captain/reports/realized-report-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type RealizedReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  allTimeGross: string;
  allTimeNet: string;
  ytdGross: string;
  ytdNet: string;
  sells: string;
  years: string;
  chartTitle: string;
  detailTitle: string;
  colYear: string;
  colSells: string;
  colWinLoss: string;
  colGross: string;
  colGrossPct: string;
  colNet: string;
  colNetPct: string;
  colAvgHold: string;
  daysUnit: string;
};

export type RealizedReportPdfInput = {
  years: RealizedYearSummary[];
  totals: RealizedReportTotals;
  /** Result per position; shown when the report covers a single year. */
  breakdown?: ReadonlyArray<{ symbol: string; net: number }>;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  labels: RealizedReportPdfLabels;
};

const REALIZED_LABEL_KEYS = [
  "title",
  "heroLabel",
  "allTimeGross",
  "allTimeNet",
  "ytdGross",
  "ytdNet",
  "sells",
  "years",
  "chartTitle",
  "detailTitle",
  "colYear",
  "colSells",
  "colWinLoss",
  "colGross",
  "colGrossPct",
  "colNet",
  "colNetPct",
  "colAvgHold",
  "daysUnit",
] as const;

export async function buildRealizedReportPdf(
  input: RealizedReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "realized" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...REALIZED_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.years.length, kind, "No realized years"),
  );
  if (validation) return validation;

  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.years.length,
    },
    async () => renderRealizedReportPdf(input),
  );
}

/** Positions listed when the report covers a single year. */
const REALIZED_PDF_TOP = 10;
/** Up to this many years fit two charts side by side. */
const REALIZED_PDF_PAIR_YEARS = 6;

async function renderRealizedReportPdf(
  input: RealizedReportPdfInput,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, totals } = input;
  const fmt = createPdfFormat(locale);
  const copy = await loadReportPdfCopy(locale);
  const years = [...input.years].sort((a, b) => a.year - b.year);
  const first = years[0]?.year ?? totals.ytdYear;
  const last = years[years.length - 1]?.year ?? totals.ytdYear;
  const signedCell = (value: number): PdfTableCell => ({
    text: fmt.signed(value, true),
    tone: pdfToneOf(value),
  });
  const pctCell = (value: number | null): PdfTableCell => ({
    text: fmt.change(value),
    tone: pdfToneOf(value),
  });
  const vsCost = (pct: number | null) =>
    pct == null
      ? null
      : {
          text: fmt.change(pct),
          tone: pdfToneOf(pct),
          basis: copy.common.vsCost,
        };

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: first === last ? String(last) : `${first}–${last}`,
    context: [input.captainName],
    documentRef: `realized-pnl-${totals.ytdYear}`,
    generatedAt,
    locale,
    labels,
  };
  const filename = `realized-pnl-${first}-${last}.pdf`;
  return composeReportPdf(frame, filename, async (layout) => {
    const insights = realizedInsights(copy.realized, fmt, {
      net: totals.allTimeNetPnl,
      gross: totals.allTimeGrossPnl,
      years: years.map((row) => ({
        year: row.year,
        net: row.totalNetPnl,
        winners: row.winners,
        losers: row.losers,
      })),
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.signed(totals.allTimeNetPnl, true),
      delta: vsCost(totals.allTimeNetPct),
    });
    const [only] = years;
    drawKpiStrip(layout, [
      {
        label: labels.allTimeGross,
        value: fmt.signed(totals.allTimeGrossPnl, true),
        tone: pdfToneOf(totals.allTimeGrossPnl),
        delta: vsCost(totals.allTimeGrossPct),
      },
      {
        label: labels.ytdNet,
        value: fmt.signed(totals.ytdNetPnl, true),
        tone: pdfToneOf(totals.ytdNetPnl),
        delta: vsCost(totals.ytdNetPct),
      },
      { label: labels.sells, value: String(totals.sellCount) },
      years.length === 1 && only
        ? {
            label: labels.colAvgHold,
            value:
              only.avgHoldingDays == null
                ? REPORT_PDF_MISSING
                : `${Math.round(only.avgHoldingDays)} ${labels.daysUnit}`,
          }
        : { label: labels.years, value: String(totals.yearCount) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const drawYears = (area: PdfChartArea) =>
      drawSignedColumns(layout.doc, area, {
        categories: years.map((row) => String(row.year)),
        values: years.map((row) => row.totalNetPnl),
        axisFormat: fmt.axis,
        valueFormat: (value) => fmt.signed(value),
      });
    if (years.length === 2) {
      drawChartBlock(layout, labels.chartTitle, 52, drawYears);
    } else if (years.length > 2) {
      let running = 0;
      const points = years.map((row) => {
        running += row.totalNetPnl;
        return { value: running };
      });
      const drawAddedUp = (area: PdfChartArea) =>
        drawTrendChart(layout.doc, area, {
          points,
          axisFormat: fmt.axis,
          axisLabels: years.map((row, index) => ({
            at: index / (years.length - 1),
            text: String(row.year),
          })),
          endLabel: fmt.signed(running),
          fromZero: true,
        });
      if (years.length <= REALIZED_PDF_PAIR_YEARS) {
        drawChartPair(layout, 56, [
          { title: labels.chartTitle, draw: drawYears },
          { title: copy.realized.cumulativeTitle, draw: drawAddedUp },
        ]);
      } else {
        drawChartBlock(layout, labels.chartTitle, 48, drawYears);
        drawChartBlock(layout, copy.realized.cumulativeTitle, 40, drawAddedUp);
      }
    }
    const breakdown = [...(input.breakdown ?? [])]
      .filter((row) => row.net !== 0)
      .sort((a, b) => Math.abs(b.net) - Math.abs(a.net))
      .slice(0, REALIZED_PDF_TOP)
      .sort((a, b) => b.net - a.net);
    if (years.length === 1 && breakdown.length > 0) {
      drawChartBlock(
        layout,
        copy.realized.breakdownTitle,
        breakdown.length * PDF_BAR_ROW,
        (area) =>
          drawDivergingBars(
            layout.doc,
            area,
            breakdown.map((row) => ({
              label: reportPdfSafeText(row.symbol),
              value: row.net,
              valueLabel: fmt.signed(row.net, true),
            })),
          ),
      );
    } else if (years.length === 1) {
      const steps = [
        { label: labels.colGross, value: totals.allTimeGrossPnl },
        { label: labels.colNet, value: totals.allTimeNetPnl },
      ];
      drawChartBlock(
        layout,
        copy.realized.summaryTitle,
        steps.length * PDF_BAR_ROW,
        (area) =>
          drawRankBars(
            layout.doc,
            area,
            steps.map((step) => ({
              ...step,
              valueLabel: fmt.signed(step.value, true),
            })),
            pdfSeriesFill(0),
          ),
      );
    }

    const winners = years.reduce((sum, row) => sum + row.winners, 0);
    const losers = years.reduce((sum, row) => sum + row.losers, 0);
    await drawTable(layout, {
      title: labels.detailTitle,
      columns: [
        { title: labels.colYear, kind: "text", narrow: true },
        { title: labels.colSells, kind: "number" },
        { title: labels.colWinLoss, kind: "number" },
        { title: labels.colGross, kind: "number" },
        { title: labels.colGrossPct, kind: "number" },
        { title: labels.colNet, kind: "number" },
        { title: labels.colNetPct, kind: "number" },
        { title: labels.colAvgHold, kind: "number" },
      ],
      rows: [...years]
        .reverse()
        .map((row) => [
          String(row.year),
          String(row.count),
          `${row.winners}/${row.losers}`,
          signedCell(row.totalGrossPnl),
          pctCell(row.grossPct),
          signedCell(row.totalNetPnl),
          pctCell(row.netPct),
          row.avgHoldingDays != null
            ? `${Math.round(row.avgHoldingDays)} ${labels.daysUnit}`
            : REPORT_PDF_MISSING,
        ]),
      totals:
        years.length > 1
          ? [
              copy.common.total,
              String(totals.sellCount),
              `${winners}/${losers}`,
              signedCell(totals.allTimeGrossPnl),
              pctCell(totals.allTimeGrossPct),
              signedCell(totals.allTimeNetPnl),
              pctCell(totals.allTimeNetPct),
              "",
            ]
          : null,
    });
  });
}

export async function exportRealizedReportPdf(
  input: RealizedReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildRealizedReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
