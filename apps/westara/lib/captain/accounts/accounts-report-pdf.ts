/** Client-safe accounts hub PDF report. */

import { accountPositionsColumnKind } from "@/lib/captain/accounts/accounts-positions-column-shared";
import { formatAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-format-shared";
import {
  type AccountSettingsRow,
  accountListEventsCount,
} from "@/lib/captain/accounts/accounts-settings-shared";
import {
  allocationBarHeight,
  drawAllocationBar,
  drawRankBars,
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
  type ReportPdfFrame,
} from "@/lib/captain/reports/pdf/design/pdf-components";
import {
  fillPdfCopy,
  loadReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  accountsInsights,
  createPdfFormat,
  pdfSharesTo100,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import {
  PDF_FILL_BTC,
  PDF_FILL_OTHER,
  PDF_FILL_XBT,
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
  reportPdfSafeText,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  firstValidationFailure,
  validateNonEmptyRows,
  validateReportPdfChromeLabels,
  validateReportPdfLocale,
  validateRequiredLabelKeys,
} from "@/lib/captain/reports/pdf/report-pdf-validate-shared";
import { type CaptainLocale, formatLocaleForUiLocale } from "@/lib/i18n/config";

export const ACCOUNTS_PDF_MAX_ROWS = 60;
export const ACCOUNTS_PDF_TOP = 5;

export type AccountsReportPdfLabels = ReportPdfChromeLabels & {
  title: string;
  heroLabel: string;
  accounts: string;
  holdings: string;
  events: string;
  cash: string;
  equities: string;
  btc: string;
  compositionTitle: string;
  detailTitle: string;
  colAccount: string;
  colType: string;
  colOwner: string;
  colHoldings: string;
  colEvents: string;
  colValue: string;
  colCurrency: string;
};

export type AccountsReportPdfInput = {
  rows: AccountSettingsRow[];
  /** Pre-resolved type labels (id → display), so PDF stays free of React/i18n. */
  typeLabels: Record<string, string>;
  captainName?: string | null;
  generatedAt?: Date;
  locale: CaptainLocale;
  baseCurrency?: string;
  labels: AccountsReportPdfLabels;
};

export type AccountsReportPdfSummary = {
  count: number;
  totalValue: number;
  holdings: number;
  events: number;
  cashValue: number;
  btcValue: number;
  equitiesValue: number;
};

const ACCOUNTS_LABEL_KEYS = [
  "title",
  "heroLabel",
  "accounts",
  "holdings",
  "events",
  "cash",
  "equities",
  "btc",
  "compositionTitle",
  "detailTitle",
  "colAccount",
  "colType",
  "colOwner",
  "colHoldings",
  "colEvents",
  "colValue",
  "colCurrency",
] as const;

export function summarizeAccountsForPdf(
  rows: AccountSettingsRow[],
): AccountsReportPdfSummary {
  let totalValue = 0;
  let holdings = 0;
  let events = 0;
  let cashValue = 0;
  let btcValue = 0;
  let equitiesValue = 0;
  for (const row of rows) {
    totalValue += row.totalValue ?? 0;
    if (accountPositionsColumnKind(row.accountType) === "instrument_count") {
      holdings += row.positionCount ?? 0;
    }
    events += accountListEventsCount(row);
    cashValue += row.cashValue ?? 0;
    btcValue += row.btcValue ?? 0;
    equitiesValue += row.equitiesValue ?? 0;
  }
  return {
    count: rows.length,
    totalValue,
    holdings,
    events,
    cashValue,
    btcValue,
    equitiesValue,
  };
}

/** Largest AUM first for a readable print table. */
export function rankAccountsForPdf(
  rows: AccountSettingsRow[],
  max = ACCOUNTS_PDF_MAX_ROWS,
): { rows: AccountSettingsRow[]; truncated: boolean; total: number } {
  const ranked = [...rows].sort(
    (a, b) => (b.totalValue ?? 0) - (a.totalValue ?? 0),
  );
  return {
    rows: ranked.slice(0, max),
    truncated: ranked.length > max,
    total: ranked.length,
  };
}

export async function buildAccountsReportPdf(
  input: AccountsReportPdfInput,
): Promise<ReportPdfResult> {
  const kind = "accounts" as const;
  const validation = firstValidationFailure(
    validateReportPdfLocale(input.locale, kind),
    validateReportPdfChromeLabels(input.labels, kind),
    validateRequiredLabelKeys(
      input.labels as unknown as Record<string, unknown>,
      [...ACCOUNTS_LABEL_KEYS],
      kind,
    ),
    validateNonEmptyRows(input.rows.length, kind, "No accounts"),
  );
  if (validation) return validation;

  const ranked = rankAccountsForPdf(input.rows);
  return runReportPdfBuild(
    {
      kind,
      locale: input.locale,
      rowCount: input.rows.length,
      truncated: ranked.truncated,
    },
    async () => renderAccountsReportPdf(input, ranked),
  );
}

/** False when the row has no known balance; it then prints as missing. */
function hasKnownBalance(row: AccountSettingsRow): boolean {
  return row.loanBalanceKnown !== false && !row.balanceMissing;
}

/** What the row adds to owned wealth; loans and unknown balances add nothing. */
function assetOf(row: AccountSettingsRow): number {
  return hasKnownBalance(row) ? Math.max(0, row.totalValue) : 0;
}

async function renderAccountsReportPdf(
  input: AccountsReportPdfInput,
  ranked: ReturnType<typeof rankAccountsForPdf>,
): Promise<ReportPdfBuild> {
  const generatedAt = input.generatedAt ?? new Date();
  const { locale, labels } = input;
  const fmt = createPdfFormat(locale, input.baseCurrency);
  const copy = await loadReportPdfCopy(locale);
  const summary = summarizeAccountsForPdf(input.rows);
  const dateStem = generatedAt.toISOString().slice(0, 10);

  const frame: ReportPdfFrame = {
    title: labels.title,
    periodLabel: fmt.day(generatedAt),
    context: [input.captainName],
    documentRef: `accounts-${dateStem}`,
    generatedAt,
    locale,
    labels,
  };
  return composeReportPdf(frame, `accounts-${dateStem}.pdf`, async (layout) => {
    const byValue = rankAccountsForPdf(input.rows, input.rows.length).rows;
    // Loans lower the total, so shares are measured against what is owned.
    const owned = byValue.reduce((sum, row) => sum + assetOf(row), 0);
    const others = byValue.slice(ranked.rows.length);
    const shares = pdfSharesTo100([
      ...ranked.rows.map(assetOf),
      others.reduce((sum, row) => sum + assetOf(row), 0),
    ]);
    const xbtValue = input.rows.reduce(
      (sum, row) => sum + (row.xbtValue ?? 0),
      0,
    );
    const classes = [
      {
        label: labels.equities,
        value: summary.equitiesValue,
        fill: pdfSeriesFill(0),
      },
      { label: labels.cash, value: summary.cashValue, fill: pdfSeriesFill(1) },
      { label: "Bitcoin BTC", value: summary.btcValue, fill: PDF_FILL_BTC },
      { label: "Bitcoin XBT", value: xbtValue, fill: PDF_FILL_XBT },
    ].filter((entry) => entry.value > 0);
    const rest = owned - classes.reduce((sum, entry) => sum + entry.value, 0);
    if (rest > 0.5) {
      classes.push({
        label: copy.accounts.other,
        value: rest,
        fill: PDF_FILL_OTHER,
      });
    }
    const classShares = pdfSharesTo100(classes.map((entry) => entry.value));
    /** Value and printed share of one asset class; null when there is none. */
    const classPart = (label: string) => {
      const index = classes.findIndex((entry) => entry.label === label);
      const entry = classes[index];
      return entry
        ? { value: entry.value, pct: classShares[index] ?? 0 }
        : null;
    };
    const insights = accountsInsights(copy.accounts, fmt, {
      total: summary.totalValue,
      accounts: ranked.rows
        .map((row, index) => ({
          name: reportPdfSafeText(row.name),
          value: assetOf(row),
          pct: shares[index] ?? 0,
        }))
        .filter((row) => row.value > 0),
      cash: classPart(labels.cash),
      bitcoin: classPart("Bitcoin BTC"),
      unknownCount: input.rows.filter((row) => !hasKnownBalance(row)).length,
    });
    drawVerdict(layout, insights.verdict);
    drawHero(layout, {
      label: labels.heroLabel,
      value: fmt.money(summary.totalValue, true),
    });
    const part = (label: string) => ({
      text: fmt.share(classPart(label)?.pct ?? 0),
      tone: "none" as const,
    });
    drawKpiStrip(layout, [
      { label: labels.accounts, value: String(summary.count) },
      { label: labels.holdings, value: String(summary.holdings) },
      { label: labels.events, value: String(summary.events) },
      {
        label: labels.equities,
        value: fmt.money(summary.equitiesValue),
        delta: part(labels.equities),
      },
      {
        label: labels.cash,
        value: fmt.money(summary.cashValue),
        delta: part(labels.cash),
      },
    ]);
    drawHighlights(layout, copy.common.highlights, insights.takeaways);

    if (classes.length > 0) {
      const segments = classes.map((entry, index) => ({
        ...entry,
        valueLabel: fmt.money(entry.value),
        shareLabel: fmt.share(classShares[index]),
      }));
      drawChartBlock(
        layout,
        labels.compositionTitle,
        allocationBarHeight(segments.length),
        (area) => drawAllocationBar(layout.doc, area, segments),
      );
    }

    if (byValue.filter((row) => assetOf(row) > 0).length > 2) {
      const bars = ranked.rows
        .map((row, index) => ({ row, share: shares[index] ?? 0 }))
        .filter(({ row }) => assetOf(row) > 0)
        .slice(0, ACCOUNTS_PDF_TOP)
        .map(({ row, share }) => ({
          label: reportPdfSafeText(row.name),
          value: row.totalValue,
          valueLabel: fmt.money(row.totalValue),
          shareLabel: fmt.share(share),
        }));
      drawChartBlock(
        layout,
        copy.accounts.byAccount,
        bars.length * PDF_BAR_ROW,
        (area) => drawRankBars(layout.doc, area, bars, pdfSeriesFill(0)),
      );
    }

    const rows: PdfTableCell[][] = ranked.rows.map((row, index) => [
      reportPdfSafeText(row.name),
      reportPdfSafeText(input.typeLabels[row.accountType] ?? row.accountType),
      reportPdfSafeText(row.ownerLabel ?? REPORT_PDF_MISSING),
      reportPdfSafeText(
        formatAccountPositionsColumn(
          {
            accountType: row.accountType,
            positionCount: row.positionCount ?? 0,
            btcQuantity: row.btcQuantity ?? 0,
            xbtQuantity: row.xbtQuantity ?? 0,
            network: row.network,
          },
          formatLocaleForUiLocale(locale),
        ),
      ).replace(/^—$/, REPORT_PDF_MISSING),
      String(accountListEventsCount(row)),
      (row.nativeCurrency ?? input.baseCurrency ?? "EUR").toUpperCase(),
      hasKnownBalance(row)
        ? fmt.money(row.totalValue, true)
        : REPORT_PDF_MISSING,
      assetOf(row) > 0 ? fmt.share(shares[index]) : REPORT_PDF_MISSING,
    ]);
    if (others.length > 0) {
      rows.push([
        fillPdfCopy(copy.common.otherRows, { count: others.length }),
        "",
        "",
        "",
        String(others.reduce((sum, r) => sum + accountListEventsCount(r), 0)),
        "",
        fmt.money(
          others.reduce((sum, row) => sum + (row.totalValue ?? 0), 0),
          true,
        ),
        fmt.share(shares[ranked.rows.length]),
      ]);
    }
    await drawTable(layout, {
      title: labels.detailTitle,
      columns: [
        { title: labels.colAccount, kind: "text" },
        { title: labels.colType, kind: "text" },
        { title: labels.colOwner, kind: "text" },
        { title: labels.colHoldings, kind: "number" },
        { title: labels.colEvents, kind: "number" },
        { title: labels.colCurrency, kind: "text" },
        { title: labels.colValue, kind: "number" },
        { title: copy.common.share, kind: "number" },
      ],
      rows,
      totals: [
        copy.common.total,
        "",
        "",
        "",
        String(summary.events),
        "",
        fmt.money(summary.totalValue, true),
        owned > 0 ? fmt.share(100) : REPORT_PDF_MISSING,
      ],
    });
    drawTruncationNote(layout, ranked, labels);
  });
}

export async function exportAccountsReportPdf(
  input: AccountsReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildAccountsReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
