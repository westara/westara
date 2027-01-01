/** Client-safe dividends PDF report. */

import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import {
  drawRankBars,
  drawSignedColumns,
  PDF_BAR_ROW,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawChartBlock,
  drawHero,
  drawHighlights,
  drawKpiStrip,
  drawTable,
  drawTruncationNote,
  drawVerdict,
  type PdfTableCell,
  pdfToneOf,
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import {
  fillPdfCopy,
  loadReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  createPdfFormat,
  dividendsInsights,
  pdfMonthlySums,
  pdfShareOf,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
  PDF_FILL_LOSS,
  PDF_FILL_OTHER,
  pdfSeriesFill,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  rankDividendRowsForPdf,
  reportPdfSafeText,
  summarizeDividendsForPdf,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type DividendsReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  gross: string;
  withholding: string;
  taxRate: string;
  payers: string;
  topPayers: string;
  detailTitle: string;
  colDate: string;
  colSymbol: string;
  colAccount: string;
  colGross: string;
  colTax: string;
  colNet: string;
};

export type DividendsReportPdfInput = {
  rows: DividendRow[];
  year: number;
  /** Net dividends of the year before, when both years are complete. */
  previousYearNetEur?: number | null;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  /** Portfolio base currency for money formatting (default EUR). */
  baseCurrency?: string;
  labels: DividendsReportPdfLabels;
};

const DIVIDENDS_LABEL_KEYS = [
  "title",
  "heroLabel",
  "gross",
  "withholding",
  "taxRate",
  "payers",
  "topPayers",
  "detailTitle",
  "colDate",
  "colSymbol",
  "colAccount",
  "colGross",
  "colTax",
  "colNet",
] as const;

export async function buildDividendsReportPdf(
  input: DividendsReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "dividends" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...DIVIDENDS_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.rows.length, kind, "No dividend rows"),
  );
  if (validation) return validation;

  const ranked = rankDividendRowsForPdf(input.rows);
  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.rows.length,
      truncated: ranked.truncated,
    },
    async () => renderDividendsReportPdf(input, ranked),
  );
}

async function renderDividendsReportPdf(
  input: DividendsReportPdfInput,
  ranked: ReturnType<typeof rankDividendRowsForPdf>,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, year } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeDividendsForPdf(input.rows);
  const previousNet = input.previousYearNetEur ?? null;
  const months = pdfMonthlySums(
    input.rows,
    year,
    (row) => row.paymentDate,
    (row) => row.netEur,
  );

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: String(year),
    context: [input.captainName],
    documentRef: `dividends-${year}`,
    generatedAt,
    locale,
    labels,
  };
  return composeReportPdf(frame, `dividends-${year}.pdf`, async (layout) => {
    const [topPayer] = summary.topPayers;
    const insights = dividendsInsights(copy.dividends, fmt, {
      year,
      net: summary.netEur,
      previousNet,
      topPayer: topPayer
        ? { symbol: reportPdfSafeText(topPayer.symbol), net: topPayer.netEur }
        : null,
      months,
    });
    drawVerdict(layout, insights.verdict);
    const gap = previousNet == null ? null : summary.netEur - previousNet;
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.money(summary.netEur, true),
      delta:
        gap == null
          ? null
          : {
              text:
                previousNet != null && previousNet > 0
                  ? `${fmt.signed(gap, true)} (${fmt.change((gap / previousNet) * 100)})`
                  : fmt.signed(gap, true),
              tone: pdfToneOf(gap),
              basis: fillPdfCopy(copy.common.vsYear, { year: year - 1 }),
            },
    });
    drawKpiStrip(layout, [
      { label: labels.gross, value: fmt.money(summary.grossEur, true) },
      {
        label: labels.withholding,
        value: fmt.money(summary.withholdingEur, true),
      },
      { label: labels.taxRate, value: fmt.share(summary.withholdingPct) },
      { label: labels.payers, value: String(summary.uniqueSymbols) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    if (months.some((value) => value !== 0)) {
      drawChartBlock(layout, copy.dividends.monthlyTitle, 46, (area) =>
        drawSignedColumns(layout.doc, area, {
          categories: months.map((_, index) => fmt.month(index + 1)),
          values: months,
          axisFormat: fmt.axis,
          valueFormat: (value) => fmt.money(value),
          fill: pdfSeriesFill(0),
        }),
      );
    }
    const payers = summary.topPayers.filter((payer) => payer.netEur > 0);
    if (payers.length > 0) {
      drawChartBlock(
        layout,
        labels.topPayers,
        payers.length * PDF_BAR_ROW,
        (area) =>
          drawRankBars(
            layout.doc,
            area,
            payers.map((payer) => ({
              label: reportPdfSafeText(payer.symbol),
              value: payer.netEur,
              valueLabel: fmt.money(payer.netEur, true),
              shareLabel: fmt.share(pdfShareOf(payer.netEur, summary.netEur)),
            })),
            pdfSeriesFill(0),
          ),
      );
    }
    if (summary.withholdingEur > 0) {
      const steps = [
        { label: labels.gross, value: summary.grossEur, fill: PDF_FILL_OTHER },
        {
          label: copy.dividends.withheldRow,
          value: summary.withholdingEur,
          fill: PDF_FILL_LOSS,
        },
        { label: labels.colNet, value: summary.netEur, fill: pdfSeriesFill(0) },
      ];
      drawChartBlock(
        layout,
        copy.dividends.withholdingTitle,
        steps.length * PDF_BAR_ROW,
        (area) =>
          drawRankBars(
            layout.doc,
            area,
            steps.map((step) => ({
              ...step,
              valueLabel: fmt.money(step.value, true),
              shareLabel: fmt.share(pdfShareOf(step.value, summary.grossEur)),
            })),
            pdfSeriesFill(0),
          ),
      );
    }

    const amounts = (rows: DividendRow[]) => {
      const sum = (pick: (row: DividendRow) => number) =>
        fmt.money(
          rows.reduce((total, row) => total + pick(row), 0),
          true,
        );
      return [
        sum((row) => row.amountEur),
        sum((row) => row.withholdingTax),
        sum((row) => row.netEur),
      ];
    };
    const rows: PdfTableCell[][] = ranked.rows.map((row) => [
      fmt.day(row.paymentDate),
      reportPdfSafeText(row.symbol),
      reportPdfSafeText(row.accountName),
      ...amounts([row]),
    ]);
    if (ranked.truncated) {
      const listed = new Set(ranked.rows.map((row) => row.id));
      const others = input.rows.filter((row) => !listed.has(row.id));
      rows.push([
        "",
        fillPdfCopy(copy.common.otherRows, { count: others.length }),
        "",
        ...amounts(others),
      ]);
    }
    await drawTable(layout, {
      title: labels.detailTitle,
      columns: [
        { title: labels.colDate, kind: "text", narrow: true },
        { title: labels.colSymbol, kind: "text" },
        { title: labels.colAccount, kind: "text" },
        { title: labels.colGross, kind: "number" },
        { title: labels.colTax, kind: "number" },
        { title: labels.colNet, kind: "number" },
      ],
      rows,
      totals: [copy.common.total, "", "", ...amounts(input.rows)],
    });
    drawTruncationNote(layout, ranked, labels);
  });
}

export async function exportDividendsReportPdf(
  input: DividendsReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildDividendsReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
