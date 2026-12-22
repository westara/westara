/** Client-safe realized P&L PDF report. */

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

function drawNetSparkline(
  doc: JsPdfDoc,
  years: RealizedYearSummary[],
  x: number,
  y: number,
  width: number,
  height: number,
) {
  const points = [...years]
    .sort((a, b) => a.year - b.year)
    .map((row) => row.totalNetPnl);
  if (points.length < 2) return;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const first = points[0] ?? 0;
  const last = points[points.length - 1] ?? first;
  const color = last >= first ? REPORT_PDF_POSITIVE : REPORT_PDF_NEGATIVE;
  reportPdfSetRgb(doc, "draw", color);
  doc.setLineWidth(0.55);
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (a == null || b == null) continue;
    doc.line(
      x + ((i - 1) / (points.length - 1)) * width,
      y + (1 - (a - min) / range) * height,
      x + (i / (points.length - 1)) * width,
      y + (1 - (b - min) / range) * height,
    );
  }
}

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

async function renderRealizedReportPdf(
  input: RealizedReportPdfInput,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const labels = input.labels;
  const totals = input.totals;
  const years = [...input.years].sort((a, b) => b.year - a.year);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: String(totals.ytdYear),
    captainName: input.captainName,
    documentRef: `realized-pnl-${totals.ytdYear}`,
    generatedAt,
    locale,
    labels,
  });

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    reportPdfFormatSignedEur(totals.allTimeNetPnl, locale, true),
    `${labels.ytdNet}: ${reportPdfFormatSignedEur(totals.ytdNetPnl, locale, true)}`,
    totals.allTimeNetPnl,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.allTimeGross,
      value: reportPdfFormatSignedEur(totals.allTimeGrossPnl, locale, true),
      hint:
        totals.allTimeGrossPct != null
          ? reportPdfFormatPct(totals.allTimeGrossPct, locale)
          : null,
      signed: totals.allTimeGrossPnl,
    },
    {
      label: labels.ytdGross,
      value: reportPdfFormatSignedEur(totals.ytdGrossPnl, locale, true),
      hint:
        totals.ytdGrossPct != null
          ? reportPdfFormatPct(totals.ytdGrossPct, locale)
          : null,
      signed: totals.ytdGrossPnl,
    },
    {
      label: labels.sells,
      value: String(totals.sellCount),
    },
    {
      label: labels.years,
      value: String(totals.yearCount),
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  if (years.length >= 2 && y < 220) {
    y = reportPdfDrawSectionTitle(doc, labels.chartTitle, REPORT_PDF_MARGIN, y);
    reportPdfHairline(
      doc,
      REPORT_PDF_MARGIN,
      y,
      REPORT_PDF_MARGIN + contentWidth,
    );
    y += 4;
    const chartH = 28;
    reportPdfSetRgb(doc, "fill", REPORT_PDF_PAPER);
    doc.roundedRect(
      REPORT_PDF_MARGIN,
      y,
      contentWidth,
      chartH + 4,
      1.2,
      1.2,
      "F",
    );
    drawNetSparkline(
      doc,
      years,
      REPORT_PDF_MARGIN + 8,
      y + 4,
      contentWidth - 16,
      chartH - 4,
    );
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    reportPdfSetRgb(doc, "text", REPORT_PDF_SUBTLE);
    const sortedAsc = [...years].sort((a, b) => a.year - b.year);
    const firstY = sortedAsc[0]?.year;
    const lastY = sortedAsc[sortedAsc.length - 1]?.year;
    if (firstY != null && lastY != null) {
      doc.text(String(firstY), REPORT_PDF_MARGIN + 8, y + chartH + 1);
      doc.text(
        String(lastY),
        REPORT_PDF_MARGIN + contentWidth - 8,
        y + chartH + 1,
        {
          align: "right",
        },
      );
    }
    y += chartH + 10;
  }

  y = reportPdfDrawSectionTitle(doc, labels.detailTitle, REPORT_PDF_MARGIN, y);
  reportPdfHairline(
    doc,
    REPORT_PDF_MARGIN,
    y,
    REPORT_PDF_MARGIN + contentWidth,
  );
  y += 3;

  await reportPdfAutoTable(doc, {
    startY: y,
    head: [
      [
        labels.colYear,
        labels.colSells,
        labels.colWinLoss,
        labels.colGross,
        labels.colGrossPct,
        labels.colNet,
        labels.colNetPct,
        labels.colAvgHold,
      ],
    ],
    body: years.map((row) => [
      String(row.year),
      String(row.count),
      `${row.winners}/${row.losers}`,
      reportPdfFormatSignedEur(row.totalGrossPnl, locale, true),
      reportPdfFormatPct(row.grossPct, locale),
      reportPdfFormatSignedEur(row.totalNetPnl, locale, true),
      reportPdfFormatPct(row.netPct, locale),
      row.avgHoldingDays != null
        ? `${Math.round(row.avgHoldingDays)} ${labels.daysUnit}`
        : "—",
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
      7: { halign: "right" },
    },
  });

  void REPORT_PDF_MUTED;
  reportPdfDrawFooters(doc, labels);
  const first = years[years.length - 1]?.year;
  const last = years[0]?.year;
  const span =
    first != null && last != null ? `${first}-${last}` : String(totals.ytdYear);
  const built = reportPdfBlobFromDoc(doc, `realized-pnl-${span}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportRealizedReportPdf(
  input: RealizedReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildRealizedReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
