/** Client-safe accounts hub PDF report. */

import { accountPositionsColumnKind } from "@/lib/captain/accounts/accounts-positions-column-shared";
import { formatAccountPositionsColumn } from "@/lib/captain/accounts/accounts-positions-format-shared";
import {
  type AccountSettingsRow,
  accountListEventsCount,
} from "@/lib/captain/accounts/accounts-settings-shared";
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
  REPORT_PDF_CONTENT_BOTTOM,
  REPORT_PDF_MARGIN,
  REPORT_PDF_MUTED,
  type ReportPdfBuild,
  type ReportPdfChromeLabels,
  type ReportPdfKpiItem,
  reportPdfFormatEur,
  reportPdfFormatPct,
  reportPdfFormatShowingOf,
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

async function renderAccountsReportPdf(
  input: AccountsReportPdfInput,
  ranked: ReturnType<typeof rankAccountsForPdf>,
): Promise<ReportPdfBuild> {
  const { jsPDF } = await import("jspdf");
  const generatedAt = input.generatedAt ?? new Date();
  const locale = input.locale;
  const ccy = input.baseCurrency ?? "EUR";
  const labels = input.labels;
  const summary = summarizeAccountsForPdf(input.rows);
  const money = (value: number | null | undefined, precise = false) =>
    reportPdfFormatEur(value, locale, precise, ccy);

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const contentWidth = reportPdfContentWidth(doc);
  const dateStem = generatedAt.toISOString().slice(0, 10);

  let y = await reportPdfDrawHeader(doc, {
    title: labels.title,
    periodLabel: dateStem,
    captainName: input.captainName,
    documentRef: `accounts-${dateStem}`,
    generatedAt,
    locale,
    labels,
  });

  y = reportPdfDrawHero(
    doc,
    y,
    labels.heroLabel,
    money(summary.totalValue, true),
    reportPdfFormatShowingOf(
      ranked.rows.length,
      ranked.total,
      labels.showingOf,
    ),
    null,
  );

  const kpis: ReportPdfKpiItem[] = [
    {
      label: labels.accounts,
      value: String(summary.count),
    },
    {
      label: labels.holdings,
      value: String(summary.holdings),
    },
    {
      label: labels.events,
      value: String(summary.events),
    },
    {
      label: labels.equities,
      value: money(summary.equitiesValue, true),
    },
  ];
  y = reportPdfDrawKpiStrip(doc, y, kpis);

  const composition = [
    {
      label: labels.equities,
      value: summary.equitiesValue,
    },
    {
      label: labels.cash,
      value: summary.cashValue,
    },
    {
      label: labels.btc,
      value: summary.btcValue,
    },
  ]
    .filter((part) => part.value > 0)
    .sort((a, b) => b.value - a.value);

  if (composition.length > 0) {
    y = reportPdfDrawSectionTitle(
      doc,
      labels.compositionTitle,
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
      composition.slice(0, ACCOUNTS_PDF_TOP).map((part) => ({
        label: part.label,
        valueLabel: money(part.value, true),
        weight: part.value,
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
        labels.colAccount,
        labels.colType,
        labels.colOwner,
        labels.colHoldings,
        labels.colEvents,
        labels.colValue,
        labels.colCurrency,
      ],
    ],
    body: ranked.rows.map((row) => [
      reportPdfSafeText(row.name).slice(0, 22),
      reportPdfSafeText(
        input.typeLabels[row.accountType] ?? row.accountType,
      ).slice(0, 16),
      reportPdfSafeText(row.ownerLabel ?? "—").slice(0, 12),
      formatAccountPositionsColumn(
        {
          accountType: row.accountType,
          positionCount: row.positionCount ?? 0,
          btcQuantity: row.btcQuantity ?? 0,
          xbtQuantity: row.xbtQuantity ?? 0,
          network: row.network,
        },
        formatLocaleForUiLocale(locale),
      ).slice(0, 14),
      String(accountListEventsCount(row)),
      row.loanBalanceKnown === false || row.balanceMissing
        ? "—"
        : money(row.totalValue, true),
      (row.nativeCurrency ?? ccy).toUpperCase().slice(0, 4),
    ]),
    columnStyles: {
      0: { halign: "left" },
      1: { halign: "left" },
      2: { halign: "left" },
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

  // Weight line only when room remains above the footer reserve
  const weightY = y + 6;
  if (
    summary.totalValue > 0 &&
    composition.length > 0 &&
    weightY < REPORT_PDF_CONTENT_BOTTOM - 4
  ) {
    const weightLine = composition
      .map(
        (part) =>
          `${part.label} ${reportPdfFormatPct((part.value / summary.totalValue) * 100, locale, 1).replace(/^\+/, "")}`,
      )
      .join("  ·  ");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    reportPdfSetRgb(doc, "text", REPORT_PDF_MUTED);
    doc.text(weightLine, REPORT_PDF_MARGIN, weightY, {
      maxWidth: contentWidth,
    });
  }

  reportPdfDrawFooters(doc, labels);
  const built = reportPdfBlobFromDoc(doc, `accounts-${dateStem}.pdf`);
  return {
    blob: built.blob,
    filename: built.filename,
    byteLength: built.byteLength,
  };
}

export async function exportAccountsReportPdf(
  input: AccountsReportPdfInput,
): Promise<ReportPdfResult> {
  const result = await buildAccountsReportPdf(input);
  const exported = exportReportPdfBuild(result);
  if (exported.ok) reportPdfAttachDebugMeta(exported.meta);
  return exported;
}
