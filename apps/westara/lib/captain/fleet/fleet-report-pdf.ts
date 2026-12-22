/** Client-safe holdings (Positionen) PDF report. */

import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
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
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatShowingOf,
  reportPdfFormatSignedEur,
  reportPdfLocaleString,
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export const FLEET_PDF_MAX_ROWS = 80;
export const FLEET_PDF_TOP_HOLDINGS = 5;

export type FleetReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  positions: string;
  unrealized: string;
  costBasis: string;
  weightOfAum: string;
  topHoldings: string;
  detailTitle: string;
  colSymbol: string;
  colAccount: string;
  colQty: string;
  colMarketValue: string;
  colUnrealized: string;
  colUnrealizedPct: string;
  colWeight: string;
};

export type FleetReportPdfInput = {
  /** Equity holdings to list (typically filtered “what you see”). */
  rows: FleetRow[];
  /** Full-fleet AUM for weight-of-AUM KPI (may include cash/BTC). */
  totalAum?: number | null;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  baseCurrency?: string;
  labels: FleetReportPdfLabels;
};

export type FleetReportPdfSummary = {
  count: number;
  marketValue: number;
  costBasis: number;
  unrealizedPnl: number;
  weightOfAumPct: number | null;
};

const FLEET_LABEL_KEYS = [
  "title",
  "heroLabel",
  "positions",
  "unrealized",
  "costBasis",
  "weightOfAum",
  "topHoldings",
  "detailTitle",
  "colSymbol",
  "colAccount",
  "colQty",
  "colMarketValue",
  "colUnrealized",
  "colUnrealizedPct",
  "colWeight",
] as const;

export function summarizeFleetRowsForPdf(
  rows: FleetRow[],
  totalAum?: number | null,
): FleetReportPdfSummary {
  let marketValue = 0;
  let costBasis = 0;
  let unrealizedPnl = 0;
  for (const row of rows) {
    marketValue += row.marketValue ?? 0;
    costBasis += row.costBasis ?? 0;
    unrealizedPnl += row.unrealizedPnl ?? 0;
  }
  const aum =
    totalAum != null && Number.isFinite(totalAum) && totalAum > 0
      ? totalAum
      : null;
  return {
    count: rows.length,
    marketValue,
    costBasis,
    unrealizedPnl,
    weightOfAumPct: aum != null ? (marketValue / aum) * 100 : null,
  };
}

/** Largest market value first for a readable print table. */
export function rankFleetRowsForPdf(
  rows: FleetRow[],
  max = FLEET_PDF_MAX_ROWS,
): { rows: FleetRow[]; truncated: boolean; total: number } {
  const ranked = [...rows].sort(
    (a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0),
  );
  return {
    rows: ranked.slice(0, max),
    truncated: ranked.length > max,
    total: ranked.length,
  };
}

function reportPdfFormatQty(
  value: number | null | undefined,
  locale: CaptainLocale,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return reportPdfSafeText(
    new Intl.NumberFormat(reportPdfLocaleString(locale), {
      maximumFractionDigits: 4,
    }).format(value),
  );
}

export async function buildFleetReportPdf(
  input: FleetReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "fleet" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...FLEET_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.rows.length, kind, "No holdings"),
  );
  if (validation) return validation;

  const ranked = rankFleetRowsForPdf(input.rows);
  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.rows.length,
      truncated: ranked.truncated,
    },
    async () => renderFleetReportPdf(input, ranked),
  );
}

async function renderFleetReportPdf(
  input: FleetReportPdfInput,
  ranked: ReturnType<typeof rankFleetRowsForPdf>,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = summarizeFleetRowsForPdf(input.rows, input.totalAum);
  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);
  const signedMoney = (value: number | null | undefined, precise = false) =>
    reportPdfFormatSignedEur(value, locale, precise, ccy);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);
  const dateStem = generatedAt.toISOString().slice(0, 10);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: dateStem,
    captainName: input.captainName,
    documentRef: `holdings-${dateStem}`,
    generatedAt,
    locale,
    labels,
  });

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    money(summary.marketValue, true),
    reportPdfFormatShowingOf(
      ranked.rows.length,
      ranked.total,
      labels.showingOf,
    ),
    summary.unrealizedPnl,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.positions,
      value: String(summary.count),
    },
    {
      label: labels.unrealized,
      value: signedMoney(summary.unrealizedPnl, true),
      signed: summary.unrealizedPnl,
    },
    {
      label: labels.costBasis,
      value: money(summary.costBasis, true),
    },
    {
      label: labels.weightOfAum,
      value:
        summary.weightOfAumPct != null
          ? reportPdfFormatPct(summary.weightOfAumPct, locale, 1).replace(
              /^\+/,
              "",
            )
          : "—",
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  const top = [...input.rows]
    .filter((r) => (r.marketValue ?? 0) > 0)
    .sort((a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0))
    .slice(0, FLEET_PDF_TOP_HOLDINGS);

  if (top.length > 0) {
    y = reportPdfDrawSectionTitle(
      doc,
      labels.topHoldings,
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
      top.map((r) => ({
        label: r.symbol,
        valueLabel: money(r.marketValue, true),
        weight: r.marketValue ?? 0,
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
        labels.colSymbol,
        labels.colAccount,
        labels.colQty,
        labels.colMarketValue,
        labels.colUnrealized,
        labels.colUnrealizedPct,
        labels.colWeight,
      ],
    ],
    body: ranked.rows.map((row) => [
      row.symbol,
      row.accountName.slice(0, 16),
      reportPdfFormatQty(row.quantity, locale),
      money(row.marketValue, true),
      signedMoney(row.unrealizedPnl, true),
      reportPdfFormatPct(row.unrealizedPct, locale, 1),
      reportPdfFormatPct(row.weightPct, locale, 1).replace(/^\+/, ""),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "left" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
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
  const built = reportPdfBlobFromDoc(doc, `holdings-${dateStem}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportFleetReportPdf(
  input: FleetReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildFleetReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
