/** Client-safe holdings (Positionen) PDF report. */

import type { FleetRow } from "@/lib/captain/fleet/fleet-shared";
import {
  allocationBarHeight,
  drawAllocationBar,
} from "@/lib/captain/reports/pdf/design/pdf-charts";
import {
  composeReportPdf,
  drawCallout,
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
  holdingsInsights,
  pdfSharesTo100,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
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
  REPORT_PDF_MISSING,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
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
import { numberFormatLocale } from "@/lib/i18n/config";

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
  if (value == null || !Number.isFinite(value)) return REPORT_PDF_MISSING;
  return reportPdfSafeText(
    new Intl.NumberFormat(numberFormatLocale(reportPdfLocaleString(locale)), {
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
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeFleetRowsForPdf(input.rows, input.totalAum);
  const dateStem = generatedAt.toISOString().slice(0, 10);
  const pnlPct =
    summary.costBasis > 0
      ? (summary.unrealizedPnl / summary.costBasis) * 100
      : null;

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: fmt.day(generatedAt),
    context: [input.captainName],
    documentRef: `holdings-${dateStem}`,
    generatedAt,
    locale,
    labels,
  };
  return composeReportPdf(frame, `holdings-${dateStem}.pdf`, async (layout) => {
    const byValue = [...input.rows].sort(
      (a, b) => (b.marketValue ?? 0) - (a.marketValue ?? 0),
    );
    const others = byValue.slice(ranked.rows.length);
    const sum = (rows: FleetRow[], pick: (row: FleetRow) => number | null) =>
      rows.reduce((total, row) => total + (pick(row) ?? 0), 0);
    const weights = pdfSharesTo100([
      ...ranked.rows.map((row) => row.marketValue ?? 0),
      sum(others, (row) => row.marketValue),
    ]);
    const insights = holdingsInsights(copy.holdings, fmt, {
      value: summary.marketValue,
      cost: summary.costBasis,
      pnl: summary.unrealizedPnl,
      rows: ranked.rows.map((row, index) => ({
        symbol: row.symbol,
        pct: weights[index] ?? 0,
        pnl: row.unrealizedPnl,
      })),
    });
    drawVerdict(layout, insights.verdict);
    const pnlDelta = {
      text: fmt.change(pnlPct),
      tone: pdfToneOf(summary.unrealizedPnl),
      basis: copy.common.vsCost,
    };
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.money(summary.marketValue, true),
      delta: {
        ...pnlDelta,
        text: `${fmt.signed(summary.unrealizedPnl, true)} (${pnlDelta.text})`,
      },
    });
    drawKpiStrip(layout, [
      { label: labels.positions, value: String(summary.count) },
      {
        label: labels.unrealized,
        value: fmt.signed(summary.unrealizedPnl, true),
        tone: pdfToneOf(summary.unrealizedPnl),
      },
      { label: labels.costBasis, value: fmt.money(summary.costBasis, true) },
      { label: labels.weightOfAum, value: fmt.share(summary.weightOfAumPct) },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    const top = byValue
      .filter((row) => (row.marketValue ?? 0) > 0)
      .slice(0, FLEET_PDF_TOP_HOLDINGS);
    if (top.length > 0) {
      const topValues = top.map((row) => row.marketValue ?? 0);
      const rest =
        summary.marketValue - topValues.reduce((sum, value) => sum + value, 0);
      const values = rest > 0.005 ? [...topValues, rest] : topValues;
      // Same rounding as the table below, so a position reads the same twice.
      const shares = weights.slice(0, top.length);
      shares.push(100 - shares.reduce((total, share) => total + share, 0));
      const segments = values.map((value, index) => ({
        label: top[index]
          ? holdingName(top[index])
          : copy.holdings.otherPositions,
        value,
        valueLabel: fmt.money(value),
        shareLabel: fmt.share(shares[index]),
        fill: top[index] ? pdfSeriesFill(index) : PDF_FILL_OTHER,
      }));
      drawChartBlock(
        layout,
        labels.topHoldings,
        allocationBarHeight(segments.length),
        (area) => drawAllocationBar(layout.doc, area, segments),
      );
    }
    if (insights.concentration) {
      drawCallout(layout, copy.holdings.concentrationTitle, [
        insights.concentration,
      ]);
    }

    const rows: PdfTableCell[][] = ranked.rows.map((row, index) => [
      reportPdfSafeText(row.symbol),
      reportPdfSafeText(row.accountName),
      reportPdfFormatQty(row.quantity, locale),
      fmt.money(row.marketValue, true),
      {
        text: fmt.signed(row.unrealizedPnl, true),
        tone: pdfToneOf(row.unrealizedPnl),
      },
      {
        text: fmt.change(row.unrealizedPct),
        tone: pdfToneOf(row.unrealizedPct),
      },
      row.marketValue == null ? REPORT_PDF_MISSING : fmt.share(weights[index]),
    ]);
    if (others.length > 0) {
      const pnl = sum(others, (row) => row.unrealizedPnl);
      rows.push([
        fillPdfCopy(copy.common.otherRows, { count: others.length }),
        "",
        "",
        fmt.money(
          sum(others, (row) => row.marketValue),
          true,
        ),
        { text: fmt.signed(pnl, true), tone: pdfToneOf(pnl) },
        "",
        fmt.share(weights[ranked.rows.length]),
      ]);
    }
    await drawTable(layout, {
      title: labels.detailTitle,
      columns: [
        { title: labels.colSymbol, kind: "text" },
        { title: labels.colAccount, kind: "text" },
        { title: labels.colQty, kind: "number" },
        { title: labels.colMarketValue, kind: "number" },
        { title: labels.colUnrealized, kind: "number" },
        { title: labels.colUnrealizedPct, kind: "number" },
        { title: labels.colWeight, kind: "number" },
      ],
      rows,
      totals: [
        copy.common.total,
        "",
        "",
        fmt.money(summary.marketValue, true),
        {
          text: fmt.signed(summary.unrealizedPnl, true),
          tone: pdfToneOf(summary.unrealizedPnl),
        },
        { text: fmt.change(pnlPct), tone: pdfToneOf(pnlPct) },
        summary.marketValue > 0 ? fmt.share(100) : REPORT_PDF_MISSING,
      ],
    });
    drawTruncationNote(layout, ranked, labels);
  });
}

/** "SAP" once, but "MSFT · Microsoft" when the name says more. */
function holdingName(row: FleetRow): string {
  const symbol = reportPdfSafeText(row.symbol);
  const name = reportPdfSafeText(row.name ?? "");
  return name && name !== symbol ? `${symbol} · ${name}` : symbol;
}

export async function exportFleetReportPdf(
  input: FleetReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildFleetReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
