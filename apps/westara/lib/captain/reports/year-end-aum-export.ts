/** Client-safe year-end AUM PDF. */

import type {
  YearEndAumRow,
  YearEndAumSummary,
  YearEndChartPoint,
} from "@/lib/captain/reports/aum-report-shared";
import {
  drawLegend,
  drawStackedColumns,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
  drawHero,
  drawHighlights,
  drawKpiStrip,
  drawTable,
  drawVerdict,
  pdfToneOf,
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import {
  fillPdfCopy,
  loadReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  createPdfFormat,
  pdfShareOf,
  yearEndInsights,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
  PDF_FILL_BTC,
  PDF_FILL_OTHER,
  type PdfFill,
  pdfSeriesFill,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import type {
  ReportPdfBuild,
  ReportPdfChromeLabels,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type YearEndAumPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  allTimeGrowth: string;
  bestYoy: string;
  worstYoy: string;
  chartTitle: string;
  colYear: string;
  colStocks: string;
  colBtc: string;
  colCash: string;
  colTaxRefund: string;
  colTotal: string;
  colYoy: string;
  exactDec31: string;
  nearYearEnd: string;
};

export type YearEndAumPdfInput = {
  rows: YearEndAumRow[];
  summary: YearEndAumSummary;
  chartSeries: YearEndChartPoint[];
  captainName: string;
  generatedAt?: Date;
  cashLabel?: string;
  /** Portfolio base currency for money formatting (default EUR). */
  baseCurrency?: string;
  locale: CaptainLocale;
  labels: YearEndAumPdfLabels;
};

const AUM_LABEL_KEYS = [
  "title",
  "heroLabel",
  "allTimeGrowth",
  "bestYoy",
  "worstYoy",
  "chartTitle",
  "colYear",
  "colStocks",
  "colBtc",
  "colCash",
  "colTaxRefund",
  "colTotal",
  "colYoy",
  "exactDec31",
  "nearYearEnd",
] as const;

/** Validate + render year-end AUM PDF (structured result). */
export async function buildYearEndAumPdf(
  input: YearEndAumPdfInput,
): Promise<ReportPdfResult> {
  const kind = "year_end_aum" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...AUM_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.rows.length, kind, "No year-end AUM rows"),
  );
  if (validation) return validation;

  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.rows.length,
    },
    async () => {
      const built = await renderYearEndAumPdf(input);
      return built;
    },
  );
}

type YearEndPart = {
  label: string;
  fill: PdfFill;
  values: Array<number | null>;
};

/** Asset classes of the chart and the table; one without any value is left out. */
function yearEndParts(
  rows: readonly YearEndAumRow[],
  labels: YearEndAumPdfLabels,
  cashLabel: string,
  otherLabel: string,
): YearEndPart[] {
  const parts: YearEndPart[] = [
    {
      label: labels.colStocks,
      fill: pdfSeriesFill(0),
      values: rows.map((row) => row.stocksEur),
    },
    {
      label: labels.colBtc,
      fill: PDF_FILL_BTC,
      values: rows.map((row) => row.btcEur),
    },
    {
      label: cashLabel,
      fill: pdfSeriesFill(1),
      values: rows.map((row) => row.cashEur),
    },
  ];
  // Whatever the classes do not explain, so the bars reach the total.
  const rest = rows.map((row, index) => {
    const gap =
      row.totalAum -
      parts.reduce((sum, part) => sum + (part.values[index] ?? 0), 0);
    return Math.abs(gap) >= 1 ? gap : null;
  });
  return [
    ...parts,
    { label: otherLabel, fill: PDF_FILL_OTHER, values: rest },
  ].filter((part) => part.values.some((value) => value));
}

async function renderYearEndAumPdf(
  input: YearEndAumPdfInput,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, summary } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const rows = [...input.rows].sort((a, b) => a.year - b.year);
  const first = rows[0] ?? null;
  const last = rows[rows.length - 1] ?? null;
  const parts = yearEndParts(
    rows,
    labels,
    input.cashLabel ?? labels.colCash,
    copy.common.other,
  );
  const largest = parts
    .map((part) => ({
      name: part.label,
      value: part.values[rows.length - 1] ?? 0,
    }))
    .sort((a, b) => b.value - a.value)[0];
  // Recorded beside the total, never part of it, so it is a column only.
  const showTaxRefund = rows.some((row) => row.taxRefundEur);
  const largestPct =
    largest && last ? pdfShareOf(largest.value, last.totalAum) : null;

  const span = first && last ? `${first.year}-${last.year}` : "";
  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: rows.length > 1 ? span.replace("-", "–") : String(last?.year),
    context: [input.captainName],
    documentRef:
      summary.latestYear != null
        ? `year-end-aum-${summary.latestYear}`
        : "year-end-aum",
    generatedAt,
    locale,
    labels,
  };
  const filename = `year-end-aum-${span}.pdf`;
  return composeReportPdf(frame, filename, async (layout) => {
    const insights = yearEndInsights(copy.yearEnd, fmt, {
      first: first ? { year: first.year, total: first.totalAum } : null,
      last: last ? { year: last.year, total: last.totalAum } : null,
      growth: summary.allTimeGrowthEur,
      growthPct: summary.allTimeGrowthPct,
      largestClass:
        largest && largestPct != null && parts.length > 1
          ? { name: largest.name, pct: largestPct }
          : null,
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.money(summary.latestAum),
      delta:
        last?.yoyChange != null
          ? {
              text: `${fmt.signed(last.yoyChange)} (${fmt.change(last.yoyChangePct)})`,
              tone: pdfToneOf(last.yoyChange),
              basis: fillPdfCopy(copy.common.vsYear, {
                year: rows[rows.length - 2]?.year ?? last.year - 1,
              }),
            }
          : null,
    });
    const yearKpi = (
      label: string,
      pct: number | null,
      year: number | null,
    ) => ({
      label,
      value: fmt.change(pct),
      tone: pdfToneOf(pct),
      delta:
        year == null ? null : { text: String(year), tone: "none" as const },
    });
    drawKpiStrip(layout, [
      {
        label: labels.allTimeGrowth,
        value: fmt.signed(summary.allTimeGrowthEur),
        tone: pdfToneOf(summary.allTimeGrowthEur),
        delta: first
          ? {
              text: fmt.change(summary.allTimeGrowthPct),
              tone: pdfToneOf(summary.allTimeGrowthPct),
              basis: fillPdfCopy(copy.common.vsYear, { year: first.year }),
            }
          : null,
      },
      {
        label: copy.yearEnd.cagr,
        value: fmt.change(insights.annualGrowthPct),
        tone: pdfToneOf(insights.annualGrowthPct),
      },
      yearKpi(labels.bestYoy, summary.bestYoyPct, summary.bestYear),
      yearKpi(labels.worstYoy, summary.worstYoyPct, summary.worstYear),
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    if (rows.length >= 2) {
      const legendH = 6;
      drawChartBlock(layout, labels.chartTitle, 62 + legendH, (area) => {
        drawStackedColumns(
          layout.doc,
          { ...area, h: area.h - legendH },
          {
            categories: rows.map((row) => String(row.year)),
            series: parts.map((part) => ({
              label: part.label,
              fill: part.fill,
              values: part.values.map((value) => value ?? 0),
            })),
            totals: rows.map((row) => row.totalAum),
            axisFormat: fmt.axis,
            totalFormat: (value) => fmt.money(value),
          },
        );
        drawLegend(layout.doc, area.x, area.y + area.h - 1.5, parts);
      });
    }

    await drawTable(layout, {
      title: labels.colTotal,
      columns: [
        { title: labels.colYear, kind: "text", narrow: true },
        ...parts.map((part) => ({
          title: part.label,
          kind: "number" as const,
        })),
        { title: labels.colTotal, kind: "number" },
        ...(showTaxRefund
          ? [{ title: labels.colTaxRefund, kind: "number" as const }]
          : []),
        { title: copy.yearEnd.colChange, kind: "number" },
        { title: labels.colYoy, kind: "number" },
      ],
      rows: rows.map((row, index) => [
        row.isExactDec31 ? String(row.year) : `${row.year} *`,
        ...parts.map((part) => fmt.money(part.values[index])),
        fmt.money(row.totalAum),
        ...(showTaxRefund ? [fmt.money(row.taxRefundEur)] : []),
        { text: fmt.signed(row.yoyChange), tone: pdfToneOf(row.yoyChange) },
        {
          text: fmt.change(row.yoyChangePct),
          tone: pdfToneOf(row.yoyChangePct),
        },
      ]),
      note: rows.some((row) => !row.isExactDec31)
        ? `* ${labels.nearYearEnd}`
        : null,
    });
  });
}

/** Build + download. Returns structured result for UI/logging. */
export async function exportYearEndAumPdf(
  input: YearEndAumPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildYearEndAumPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
