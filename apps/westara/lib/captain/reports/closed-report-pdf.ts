/** Client-safe closed positions PDF report. */

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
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
  rankClosedRowsForPdf,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatShowingOf,
  reportPdfFormatSignedEur,
  summarizeClosedPositionsForPdf,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export type ClosedReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  closes: string;
  /** Gross trade P&L (before sell fees/tax). */
  grossPnl: string;
  avgHold: string;
  dividends: string;
  fees: string;
  winLossHint: string;
  topWinners: string;
  topLosers: string;
  detailTitle: string;
  colSymbol: string;
  colAccount: string;
  colClose: string;
  colDays: string;
  colNet: string;
  colPct: string;
  daysUnit: string;
  /**
   * Hero subline template with `{year}`, `{count}`, `{fees}`.
   * Example: "{year} · {count} closes · Fees {fees}"
   */
  scopeLine: string;
};

export type ClosedReportPdfInput = {
  rows: ClosedPositionRow[];
  year: number;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  /** Portfolio base currency for money formatting (default EUR). */
  baseCurrency?: string;
  labels: ClosedReportPdfLabels;
};

const CLOSED_LABEL_KEYS = [
  "title",
  "heroLabel",
  "closes",
  "grossPnl",
  "avgHold",
  "dividends",
  "fees",
  "winLossHint",
  "topWinners",
  "topLosers",
  "detailTitle",
  "colSymbol",
  "colAccount",
  "colClose",
  "colDays",
  "colNet",
  "colPct",
  "daysUnit",
  "scopeLine",
] as const;

export async function buildClosedReportPdf(
  input: ClosedReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "closed" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...CLOSED_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.rows.length, kind, "No closed positions"),
  );
  if (validation) return validation;

  const ranked = rankClosedRowsForPdf(input.rows);
  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.rows.length,
      truncated: ranked.truncated,
    },
    async () => renderClosedReportPdf(input, ranked),
  );
}

async function renderClosedReportPdf(
  input: ClosedReportPdfInput,
  ranked: ReturnType<typeof rankClosedRowsForPdf>,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = summarizeClosedPositionsForPdf(input.rows);
  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);
  const signedMoney = (value: number | null | undefined, precise = false) =>
    reportPdfFormatSignedEur(value, locale, precise, ccy);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: String(input.year),
    captainName: input.captainName,
    documentRef: `closed-positions-${input.year}`,
    generatedAt,
    locale,
    labels,
  });

  const feesAndTax = summary.fees + summary.tradeTax;
  const scopeHint = labels.scopeLine
    .replace("{year}", String(input.year))
    .replace("{count}", String(summary.count))
    .replace("{fees}", money(feesAndTax, true));

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    signedMoney(summary.netPnl, true),
    scopeHint,
    summary.netPnl,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.closes,
      value: String(summary.count),
      hint: labels.winLossHint
        .replace("{wins}", String(summary.winCount))
        .replace("{losses}", String(summary.lossCount)),
    },
    {
      label: labels.grossPnl,
      value: signedMoney(summary.grossPnl, true),
      signed: summary.grossPnl,
      hint: labels.fees.replace("{fees}", money(feesAndTax, true)),
    },
    {
      label: labels.avgHold,
      value:
        summary.avgHoldDays != null
          ? `${Math.round(summary.avgHoldDays)} ${labels.daysUnit}`
          : "—",
    },
    {
      label: labels.dividends,
      value: money(summary.dividendsNet, true),
      signed: summary.dividendsNet,
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  // Top winners / losers bars — net impact (what the hero optimizes for)
  const winners = [...input.rows]
    .filter((r) => r.netPnlEur > 0)
    .sort((a, b) => b.netPnlEur - a.netPnlEur)
    .slice(0, 3);
  const losers = [...input.rows]
    .filter((r) => r.netPnlEur < 0)
    .sort((a, b) => a.netPnlEur - b.netPnlEur)
    .slice(0, 3);

  if (winners.length > 0 || losers.length > 0) {
    if (winners.length > 0) {
      y = reportPdfDrawSectionTitle(
        doc,
        labels.topWinners,
        REPORT_PDF_MARGIN,
        y,
      );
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
        winners.map((r) => ({
          label: r.symbol,
          valueLabel: signedMoney(r.netPnlEur, true),
          weight: r.netPnlEur,
        })),
      );
    }
    if (losers.length > 0 && y < 200) {
      y = reportPdfDrawSectionTitle(
        doc,
        labels.topLosers,
        REPORT_PDF_MARGIN,
        y,
      );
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
        losers.map((r) => ({
          label: r.symbol,
          valueLabel: signedMoney(r.netPnlEur, true),
          weight: r.netPnlEur,
        })),
      );
    }
  }

  // Detail table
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
        labels.colSymbol,
        labels.colAccount,
        labels.colClose,
        labels.colDays,
        labels.colNet,
        labels.colPct,
      ],
    ],
    body: ranked.rows.map((row) => [
      row.symbol,
      row.accountName.slice(0, 18),
      row.closeDate,
      row.holdingDays != null ? String(row.holdingDays) : "—",
      signedMoney(row.netPnlEur, true),
      reportPdfFormatPct(row.realizedPct, locale, 1),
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
  const built = reportPdfBlobFromDoc(doc, `closed-positions-${input.year}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportClosedReportPdf(
  input: ClosedReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildClosedReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
