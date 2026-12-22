/** Client-safe year-end AUM PDF — pure jsPDF (no DOM capture). */

import type {
  YearEndAumRow,
  YearEndAumSummary,
  YearEndChartPoint,
} from "@/lib/captain/reports/aum-report-shared";
import {
  type JsPdfDoc,
  reportPdfAutoTable,
  reportPdfBlobFromDoc,
  reportPdfContentWidth,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawHero,
  reportPdfDrawKpiStrip,
  reportPdfDrawSectionTitle,
  reportPdfHairline,
  reportPdfSetRgb,
} from "@/lib/captain/reports/pdf/report-pdf-chrome";
import {
  exportReportPdfBuild,
  reportPdfAttachDebugMeta,
  runReportPdfBuild,
} from "@/lib/captain/reports/pdf/report-pdf-pipeline";
import type { ReportPdfResult } from "@/lib/captain/reports/pdf/report-pdf-result-shared";
import {
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  REPORT_PDF_NEGATIVE,
  REPORT_PDF_PAPER,
  REPORT_PDF_POSITIVE,
  REPORT_PDF_SUBTLE,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatSignedEur,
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

/** Draw multi-year AUM line for the print chart band (instant, no DOM). */
function drawAumSparkline(
  doc: JsPdfDoc,
  series: YearEndChartPoint[],
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const points = series
    .filter((p) => Number.isFinite(p.totalAum) && p.totalAum > 0)
    .map((p) => p.totalAum);
  if (points.length < 2) return;

  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const first = points[0] ?? 0;
  const last = points[points.length - 1] ?? first;
  const color = last >= first ? REPORT_PDF_POSITIVE : REPORT_PDF_NEGATIVE;

  reportPdfSetRgb(doc, "draw", color);
  doc.setLineWidth(0.6);
  doc.setLineJoin("round");
  doc.setLineCap("round");

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a == null || b == null) continue;
    const x1 = x + ((i - 1) / (points.length - 1)) * width;
    const x2 = x + (i / (points.length - 1)) * width;
    const y1 = y + (1 - (a - min) / range) * height;
    const y2 = y + (1 - (b - min) / range) * height;
    doc.line(x1, y1, x2, y2);
  }

  const lastX = x + width;
  const lastY = y + (1 - (last - min) / range) * height;
  reportPdfSetRgb(doc, "fill", color);
  doc.circle(lastX, lastY, 0.8, "F");
}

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

async function renderYearEndAumPdf(
  input: YearEndAumPdfInput,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");

  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = input.summary;
  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);
  const signedMoney = (value: number | null | undefined, precise = false) =>
    reportPdfFormatSignedEur(value, locale, precise, ccy);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: summary.latestYear != null ? String(summary.latestYear) : null,
    captainName: input.captainName,
    documentRef:
      summary.latestYear != null
        ? `year-end-aum-${summary.latestYear}`
        : "year-end-aum",
    generatedAt,
    locale,
    labels,
  });

  // Hero — latest AUM
  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    money(summary.latestAum),
    summary.latestYear != null ? `${summary.latestYear}` : null,
    summary.allTimeGrowthEur,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.allTimeGrowth,
      value: signedMoney(summary.allTimeGrowthEur),
      hint:
        summary.allTimeGrowthPct != null
          ? reportPdfFormatPct(summary.allTimeGrowthPct, locale)
          : null,
      signed: summary.allTimeGrowthEur,
    },
    {
      label: labels.bestYoy,
      value: reportPdfFormatPct(summary.bestYoyPct, locale),
      hint: summary.bestYear != null ? String(summary.bestYear) : null,
      signed: summary.bestYoyPct,
    },
    {
      label: labels.worstYoy,
      value: reportPdfFormatPct(summary.worstYoyPct, locale),
      hint: summary.worstYear != null ? String(summary.worstYear) : null,
      signed: summary.worstYoyPct,
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  // Table
  const tableRows = [...input.rows].sort((a, b) => a.year - b.year);
  y = reportPdfDrawSectionTitle(doc, labels.colTotal, REPORT_PDF_MARGIN, y);
  reportPdfHairline(
    doc,
    REPORT_PDF_MARGIN,
    y,
    REPORT_PDF_MARGIN + contentWidth,
  );
  y += 3;

  y = await reportPdfAutoTable(doc, {
    startY: y,
    head: [
      [
        labels.colYear,
        labels.colStocks,
        labels.colBtc,
        input.cashLabel ?? labels.colCash,
        labels.colTaxRefund,
        labels.colTotal,
        labels.colYoy,
      ],
    ],
    body: tableRows.map((row) => [
      String(row.year),
      money(row.stocksEur),
      money(row.btcEur),
      money(row.cashEur),
      money(row.taxRefundEur),
      money(row.totalAum),
      reportPdfFormatPct(row.yoyChangePct, locale),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
    },
  });

  // Chart band — pure vector sparkline (never blocks on DOM/html2canvas)
  if (input.chartSeries.length >= 2 && y < 230) {
    y = reportPdfDrawSectionTitle(doc, labels.chartTitle, REPORT_PDF_MARGIN, y);
    reportPdfHairline(
      doc,
      REPORT_PDF_MARGIN,
      y,
      REPORT_PDF_MARGIN + contentWidth,
    );
    y += 4;
    const chartH = 42;
    reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
    doc.roundedRect(
      REPORT_PDF_MARGIN,
      y,
      contentWidth,
      chartH + 6,
      1.2,
      1.2,
      "F",
    );

    drawAumSparkline(
      doc,
      input.chartSeries,
      REPORT_PDF_MARGIN + 8,
      y + 6,
      contentWidth - 16,
      chartH - 6,
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    const first = input.chartSeries[0]?.year;
    const last = input.chartSeries[input.chartSeries.length - 1]?.year;
    if (first && last) {
      doc.text(String(first), REPORT_PDF_MARGIN + 8, y + chartH + 2);
      doc.text(
        String(last),
        REPORT_PDF_MARGIN + contentWidth - 8,
        y + chartH + 2,
        {
          align: "right",
        },
      );
    }
    y += chartH + 10;
  }

  // Exact Dec 31 note
  const mixed = tableRows.some((r) => !r.isExactDec31);
  if (mixed) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(
      `${labels.exactDec31} · ${labels.nearYearEnd}`,
      REPORT_PDF_MARGIN,
      Math.min(y + 2, 270),
      { maxWidth: contentWidth },
    );
  }

  reportPdfDrawFooters(doc, labels);

  const firstYear = tableRows[0]?.year;
  const lastYear = tableRows[tableRows.length - 1]?.year;
  const yearSpan =
    firstYear != null && lastYear != null
      ? `${firstYear}-${lastYear}`
      : generatedAt.toISOString().slice(0, 10);
  const built = reportPdfBlobFromDoc(doc, `year-end-aum-${yearSpan}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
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
