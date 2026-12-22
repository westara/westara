/** Client-safe dividends PDF report. */

import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import {
  reportPdfAutoTable,
  reportPdfBlobFromDoc,
  reportPdfContentWidth,
  reportPdfDrawFooters,
  reportPdfDrawHeader,
  reportPdfDrawHero,
  reportPdfDrawKpiStrip,
  reportPdfDrawRankBars,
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
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  rankDividendRowsForPdf,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatShowingOf,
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
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = summarizeDividendsForPdf(input.rows);
  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: String(input.year),
    captainName: input.captainName,
    documentRef: `dividends-${input.year}`,
    generatedAt,
    locale,
    labels,
  });

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    money(summary.netEur, true),
    reportPdfFormatShowingOf(
      ranked.rows.length,
      ranked.total,
      labels.showingOf,
    ),
    summary.netEur,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.gross,
      value: money(summary.grossEur, true),
    },
    {
      label: labels.withholding,
      value: money(summary.withholdingEur, true),
    },
    {
      label: labels.taxRate,
      value:
        summary.withholdingPct != null
          ? reportPdfFormatPct(summary.withholdingPct, locale, 1).replace(
              /^\+/,
              "",
            )
          : "—",
    },
    {
      label: labels.payers,
      value: String(summary.uniqueSymbols),
      hint: String(summary.count),
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  if (summary.topPayers.length > 0) {
    y = reportPdfDrawSectionTitle(doc, labels.topPayers, REPORT_PDF_MARGIN, y);
    reportPdfHairline(
      doc,
      REPORT_PDF_MARGIN,
      y,
      REPORT_PDF_MARGIN + contentWidth,
    );
    y += 4;
    y = reportPdfDrawRankBars(
      doc,
      y,
      summary.topPayers.map((p) => ({
        label: p.symbol,
        valueLabel: money(p.netEur, true),
        weight: p.netEur,
      })),
    );
  }

  y = reportPdfDrawSectionTitle(doc, labels.detailTitle, REPORT_PDF_MARGIN, y);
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
        labels.colDate,
        labels.colSymbol,
        labels.colAccount,
        labels.colGross,
        labels.colTax,
        labels.colNet,
      ],
    ],
    body: ranked.rows.map((row) => [
      row.paymentDate,
      row.symbol,
      row.accountName.slice(0, 18),
      money(row.amountEur, true),
      money(row.withholdingTax, true),
      money(row.netEur, true),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "left" },
      2: { halign: "left" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
    },
  });

  if (ranked.truncated) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(
      `${reportPdfFormatShowingOf(ranked.rows.length, ranked.total, labels.showingOf)} · ${labels.truncatedCsvHint}`,
      REPORT_PDF_MARGIN,
      Math.min(y + 2, 270),
      { maxWidth: contentWidth },
    );
  }

  reportPdfDrawFooters(doc, labels);
  const built = reportPdfBlobFromDoc(doc, `dividends-${input.year}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportDividendsReportPdf(
  input: DividendsReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildDividendsReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
