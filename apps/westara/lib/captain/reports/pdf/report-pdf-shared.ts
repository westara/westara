/** Client-safe report PDF — pure formatters, types, and summary builders. */

import type { ClosedPositionRow } from "@/lib/captain/reports/closed-positions-shared";
import type { DividendRow } from "@/lib/captain/reports/dividends-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

export const REPORT_PDF_MARGIN = 16;
export const REPORT_PDF_PAGE_HEIGHT = 297;
/** Reserve for two-line footer + hairline (≥10mm print safe edge). */
export const REPORT_PDF_FOOTER_RESERVE = 20;
export const REPORT_PDF_CONTENT_BOTTOM =
  REPORT_PDF_PAGE_HEIGHT - REPORT_PDF_FOOTER_RESERVE;

export const REPORT_PDF_INK: [number, number, number] = [30, 30, 30];
export const REPORT_PDF_MUTED: [number, number, number] = [90, 90, 90];
export const REPORT_PDF_SUBTLE: [number, number, number] = [120, 120, 120];
export const REPORT_PDF_PAPER: [number, number, number] = [248, 246, 240];
export const REPORT_PDF_BRASS: [number, number, number] = [176, 141, 87];
export const REPORT_PDF_POSITIVE: [number, number, number] = [40, 120, 78];
export const REPORT_PDF_NEGATIVE: [number, number, number] = [160, 60, 55];
export const REPORT_PDF_RULE: [number, number, number] = [220, 216, 208];
export const REPORT_PDF_HEAD: [number, number, number] = [40, 40, 40];
export const REPORT_PDF_WHITE: [number, number, number] = [255, 255, 255];
export const REPORT_PDF_ALT_ROW: [number, number, number] = [250, 250, 248];

export type ReportPdfChromeLabels = {
  brand: string;
  /** Primary sensitivity label (e.g. Confidential). */
  confidential: string;
  /** GDPR-aware second line (e.g. Personal data). */
  personalData: string;
  generatedTemplate: string;
  /** Primary disclaimer line. */
  footer: string;
  /** Secondary trust line (as-of / personal use). */
  footerSecondary: string;
  pageOf: string;
  showingOf: string;
  truncatedCsvHint: string;
  /** Template with `{ref}` for document reference stem. */
  refTemplate: string;
};

/** Letterspace a short brand word for institutional print feel. */
export function reportPdfLetterspace(text: string, gap = "\u2009"): string {
  const chars = [...text.trim().toUpperCase()];
  if (chars.length <= 1) return chars.join("");
  return chars.join(gap);
}

export function reportPdfFormatRef(refStem: string, template: string): string {
  const stem = reportPdfSafeText(refStem).replace(/\.pdf$/i, "");
  return template.replace("{ref}", stem);
}

export type ReportPdfKpiItem = {
  label: string;
  value: string;
  hint?: string | null;
  /** When set, value uses signed green/red. */
  signed?: number | null;
};

export type ReportPdfBuild = {
  blob: Blob;
  filename: string;
  byteLength: number;
};

/** Helvetica-safe: strip NBSP / unicode minus from money formatters. */
export function reportPdfSafeText(value: string): string {
  return value
    .replace(/[\u00A0\u202F\u2009\u2007]/g, " ")
    .replace(/\u2060/g, "")
    .replace(/\u2212/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export function reportPdfLocaleString(locale: CaptainLocale): string {
  return formatLocaleForUiLocale(locale);
}

function normalizeReportPdfCurrency(currency?: string | null): string {
  const code = (currency ?? "EUR").trim().toUpperCase();
  return /^[A-Z]{3}$/.test(code) ? code : "EUR";
}

export function reportPdfFormatEur(
  value: number | null | undefined,
  locale: CaptainLocale,
  precise = false,
  currency: string = "EUR",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return reportPdfSafeText(
    new Intl.NumberFormat(reportPdfLocaleString(locale), {
      style: "currency",
      currency: normalizeReportPdfCurrency(currency),
      maximumFractionDigits: precise ? 2 : 0,
      minimumFractionDigits: precise ? 2 : 0,
    }).format(value),
  );
}

export function reportPdfFormatSignedEur(
  value: number | null | undefined,
  locale: CaptainLocale,
  precise = false,
  currency: string = "EUR",
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const body = reportPdfFormatEur(Math.abs(value), locale, precise, currency);
  if (value > 0) return `+${body}`;
  if (value < 0) return `-${body}`;
  return body;
}

export function reportPdfFormatPct(
  value: number | null | undefined,
  locale: CaptainLocale,
  digits = 1,
): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const body = new Intl.NumberFormat(reportPdfLocaleString(locale), {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(abs);
  if (value > 0) return `+${body}\u00a0%`;
  if (value < 0) return `-${body}\u00a0%`;
  return `${body}\u00a0%`;
}

export function reportPdfFormatGeneratedAt(
  date: Date,
  locale: CaptainLocale,
  template: string,
): string {
  const dateLabel = date.toLocaleString(locale === "de" ? "de-DE" : "en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return template.replace("{date}", dateLabel);
}

export function reportPdfFormatPageOf(
  page: number,
  total: number,
  template: string,
): string {
  return template
    .replace("{page}", String(page))
    .replace("{total}", String(total));
}

export function reportPdfFormatShowingOf(
  shown: number,
  total: number,
  template: string,
): string {
  return template
    .replace("{shown}", String(shown))
    .replace("{total}", String(total));
}

export function downloadReportPdfBlob(blob: Blob, filename: string): void {
  if (typeof document === "undefined") return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
}

// ── Closed positions summary ──────────────────────────────────────────

export const CLOSED_PDF_MAX_ROWS = 40;

export type ClosedReportPdfSummary = {
  count: number;
  netPnl: number;
  grossPnl: number;
  winCount: number;
  lossCount: number;
  flatCount: number;
  winRatePct: number | null;
  avgHoldDays: number | null;
  dividendsNet: number;
  fees: number;
  tradeTax: number;
};

/**
 * Roll up closed rows for PDF hero/KPIs.
 * Win/loss follows page KPI: gross trade P&L (realizedPnl), not net.
 */
export function summarizeClosedPositionsForPdf(
  rows: ClosedPositionRow[],
): ClosedReportPdfSummary {
  let netPnl = 0;
  let grossPnl = 0;
  let winCount = 0;
  let lossCount = 0;
  let flatCount = 0;
  let holdSum = 0;
  let holdN = 0;
  let dividendsNet = 0;
  let fees = 0;
  let tradeTax = 0;

  for (const row of rows) {
    const net = row.netPnlEur;
    const gross = row.realizedPnl ?? 0;
    netPnl += net;
    grossPnl += gross;
    dividendsNet += row.dividendsNetEur;
    fees += row.feesTotal;
    tradeTax += row.tradeTaxTotal;
    // Match page ClosedReportKpiStrip / computeClosedTotals (gross W/L).
    if (gross > 0) winCount += 1;
    else if (gross < 0) lossCount += 1;
    else flatCount += 1;
    if (row.holdingDays != null && Number.isFinite(row.holdingDays)) {
      holdSum += row.holdingDays;
      holdN += 1;
    }
  }

  const decided = winCount + lossCount;
  return {
    count: rows.length,
    netPnl,
    grossPnl,
    winCount,
    lossCount,
    flatCount,
    winRatePct: decided > 0 ? (winCount / decided) * 100 : null,
    avgHoldDays: holdN > 0 ? holdSum / holdN : null,
    dividendsNet,
    fees,
    tradeTax,
  };
}

/** Largest |net P&L| first for a readable print table. */
export function rankClosedRowsForPdf(
  rows: ClosedPositionRow[],
  max = CLOSED_PDF_MAX_ROWS,
): { rows: ClosedPositionRow[]; truncated: boolean; total: number } {
  const ranked = [...rows].sort(
    (a, b) => Math.abs(b.netPnlEur) - Math.abs(a.netPnlEur),
  );
  return {
    rows: ranked.slice(0, max),
    truncated: ranked.length > max,
    total: ranked.length,
  };
}

// ── Dividends summary ─────────────────────────────────────────────────

export const DIVIDENDS_PDF_MAX_ROWS = 50;
export const DIVIDENDS_PDF_TOP_PAYERS = 6;

export type DividendTopPayerPdf = {
  symbol: string;
  netEur: number;
  count: number;
};

export type DividendsReportPdfSummary = {
  count: number;
  grossEur: number;
  withholdingEur: number;
  netEur: number;
  uniqueSymbols: number;
  withholdingPct: number | null;
  topPayers: DividendTopPayerPdf[];
};

export function summarizeDividendsForPdf(
  rows: DividendRow[],
): DividendsReportPdfSummary {
  let grossEur = 0;
  let withholdingEur = 0;
  let netEur = 0;
  const bySymbol = new Map<string, { netEur: number; count: number }>();

  for (const row of rows) {
    grossEur += row.amountEur;
    withholdingEur += row.withholdingTax;
    netEur += row.netEur;
    const cur = bySymbol.get(row.symbol) ?? { netEur: 0, count: 0 };
    cur.netEur += row.netEur;
    cur.count += 1;
    bySymbol.set(row.symbol, cur);
  }

  const topPayers = [...bySymbol.entries()]
    .map(([symbol, v]) => ({ symbol, netEur: v.netEur, count: v.count }))
    .sort((a, b) => b.netEur - a.netEur)
    .slice(0, DIVIDENDS_PDF_TOP_PAYERS);

  return {
    count: rows.length,
    grossEur,
    withholdingEur,
    netEur,
    uniqueSymbols: bySymbol.size,
    withholdingPct: grossEur > 0 ? (withholdingEur / grossEur) * 100 : null,
    topPayers,
  };
}

export function rankDividendRowsForPdf(
  rows: DividendRow[],
  max = DIVIDENDS_PDF_MAX_ROWS,
): { rows: DividendRow[]; truncated: boolean; total: number } {
  const ranked = [...rows].sort((a, b) =>
    b.paymentDate.localeCompare(a.paymentDate),
  );
  return {
    rows: ranked.slice(0, max),
    truncated: ranked.length > max,
    total: ranked.length,
  };
}
