/** Client-safe closed positions PDF report. */

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import {
  drawDivergingBars,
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
  closedInsights,
  createPdfFormat,
  pdfMonthlySums,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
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
  rankClosedRowsForPdf,
  reportPdfSafeText,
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

/** Gains and losses listed in the chart, each side. */
const CLOSED_PDF_TOP = 5;

async function renderClosedReportPdf(
  input: ClosedReportPdfInput,
  ranked: ReturnType<typeof rankClosedRowsForPdf>,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels, year } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeClosedPositionsForPdf(input.rows);
  const days = (value: number | null) =>
    value == null
      ? REPORT_PDF_MISSING
      : `${Math.round(value)} ${labels.daysUnit}`;
  const signedCell = (value: number): PdfTableCell => ({
    text: fmt.signed(value, true),
    tone: pdfToneOf(value),
  });

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: String(year),
    context: [input.captainName],
    documentRef: `closed-positions-${year}`,
    generatedAt,
    locale,
    labels,
  };
  const filename = `closed-positions-${year}.pdf`;
  return composeReportPdf(frame, filename, async (layout) => {
    const insights = closedInsights(copy.closed, fmt, {
      year,
      net: summary.netPnl,
      rows: input.rows.map((row) => ({
        symbol: reportPdfSafeText(row.symbol),
        net: row.netPnlEur,
      })),
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.signed(summary.netPnl, true),
      note: labels.scopeLine
        .replace("{year}", String(year))
        .replace("{count}", String(summary.count))
        .replace("{fees}", fmt.money(summary.fees + summary.tradeTax, true)),
    });
    drawKpiStrip(layout, [
      {
        label: labels.closes,
        value: String(summary.count),
        delta: {
          // Only the counts: the rest of the hint is about the screen.
          text: (labels.winLossHint.split(" · ")[0] ?? "")
            .replace("{wins}", String(summary.winCount))
            .replace("{losses}", String(summary.lossCount)),
          tone: "none",
        },
      },
      { label: copy.closed.winShare, value: fmt.share(summary.winRatePct) },
      {
        label: labels.grossPnl,
        value: fmt.signed(summary.grossPnl, true),
        tone: pdfToneOf(summary.grossPnl),
      },
      { label: labels.avgHold, value: days(summary.avgHoldDays) },
      { label: labels.dividends, value: fmt.money(summary.dividendsNet, true) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const gains = input.rows
      .filter((row) => row.netPnlEur > 0)
      .sort((a, b) => b.netPnlEur - a.netPnlEur);
    // Losses always get their own places in the chart, however small.
    const losses = input.rows
      .filter((row) => row.netPnlEur < 0)
      .sort((a, b) => a.netPnlEur - b.netPnlEur);
    const top = [
      ...gains.slice(0, CLOSED_PDF_TOP),
      ...losses.slice(0, CLOSED_PDF_TOP).reverse(),
    ];
    if (top.length > 0) {
      drawChartBlock(
        layout,
        copy.closed.topTitle,
        top.length * PDF_BAR_ROW,
        (area) =>
          drawDivergingBars(
            layout.doc,
            area,
            top.map((row) => ({
              label: reportPdfSafeText(row.symbol),
              value: row.netPnlEur,
              valueLabel: fmt.signed(row.netPnlEur, true),
            })),
          ),
      );
    }
    const sumOf = (
      rows: ClosedPositionRow[],
      pick: (row: ClosedPositionRow) => number,
    ) => rows.reduce((total, row) => total + pick(row), 0);
    if (gains.length > 0 && losses.length > 0) {
      const sides = [
        { label: copy.closed.wins, rows: gains },
        { label: copy.closed.losses, rows: losses },
      ].map(({ label, rows }) => {
        const value = sumOf(rows, (row) => row.netPnlEur);
        return {
          label: `${label} (${rows.length})`,
          value,
          valueLabel: fmt.signed(value, true),
        };
      });
      drawChartBlock(
        layout,
        copy.closed.winLossTitle,
        sides.length * PDF_BAR_ROW,
        (area) => drawDivergingBars(layout.doc, area, sides),
      );
    }
    const months = pdfMonthlySums(
      input.rows,
      year,
      (row) => row.closeDate,
      (row) => row.netPnlEur,
    );
    if (months.filter((value) => value !== 0).length >= 2) {
      drawChartBlock(layout, copy.closed.monthlyTitle, 44, (area) =>
        drawSignedColumns(layout.doc, area, {
          categories: months.map((_, index) => fmt.month(index + 1)),
          values: months,
          axisFormat: fmt.axis,
          valueFormat: (value) => fmt.signed(value),
        }),
      );
    }

    const rows: PdfTableCell[][] = ranked.rows.map((row) => [
      reportPdfSafeText(row.symbol),
      reportPdfSafeText(row.accountName),
      fmt.day(row.closeDate),
      row.holdingDays == null ? REPORT_PDF_MISSING : String(row.holdingDays),
      signedCell(row.netPnlEur),
      { text: fmt.change(row.realizedPct), tone: pdfToneOf(row.realizedPct) },
    ]);
    if (ranked.truncated) {
      const listed = new Set(ranked.rows.map((row) => row.id));
      const others = input.rows.filter((row) => !listed.has(row.id));
      rows.push([
        fillPdfCopy(copy.common.otherRows, { count: others.length }),
        "",
        "",
        "",
        signedCell(sumOf(others, (row) => row.netPnlEur)),
        "",
      ]);
    }
    await drawTable(layout, {
      title: labels.detailTitle,
      columns: [
        { title: labels.colSymbol, kind: "text" },
        { title: labels.colAccount, kind: "text" },
        { title: labels.colClose, kind: "text", narrow: true },
        { title: labels.colDays, kind: "number" },
        { title: labels.colNet, kind: "number" },
        { title: labels.colPct, kind: "number" },
      ],
      rows,
      totals: [copy.common.total, "", "", "", signedCell(summary.netPnl), ""],
    });
    drawTruncationNote(layout, ranked, labels);
  });
}

export async function exportClosedReportPdf(
  input: ClosedReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildClosedReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
