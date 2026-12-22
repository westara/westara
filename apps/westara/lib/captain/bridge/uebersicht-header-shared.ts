/**
 * Übersicht header: Heute line, the
 * small range-% line, chart / donut names and the hide-amounts wording.
 * Pure helpers so the strings can be tested without React.
 */
import {
  type BridgeNetWorthTrend,
  type BridgeNetWorthWindow,
  bridgeNetWorthPlotValues,
  bridgeNetWorthRecordStartDate,
  isBridgeNetWorthTrendSparse,
  sliceBridgeNetWorthTrend,
} from "@/lib/captain/bridge/family-wealth-shared";
import {
  formatDate,
  formatMoney,
  formatPercentPoints,
  formatSignedDeltaMoney,
  formatSignedDeltaPct,
} from "@/lib/captain/core/formatters";
import { formatMessage } from "@/lib/i18n/message-format";

/** Raw templates from `bridge.uebersicht.*` (English fallbacks below). */
export type UebersichtCopy = {
  today: string;
  since: string;
  /** Header line 2 label after the range %: “im Zeitraum”. */
  inPeriod: string;
  range30d: string;
  rangeYtd: string;
  range1y: string;
  drivers: string;
  amountHidden: string;
  chartTitle: string;
  chartAria: string;
  chartAriaHidden: string;
  donutAria: string;
};

export const EN_UEBERSICHT_COPY: UebersichtCopy = {
  today: "today",
  since: "since {date}",
  inPeriod: "in period",
  range30d: "30 days",
  rangeYtd: "year to date",
  range1y: "1 year",
  drivers: "Today’s drivers: {tickers}",
  amountHidden: "Amount hidden",
  chartTitle: "Net worth",
  chartAria: "{title}, {range}: from {start} to {end} ({pct})",
  chartAriaHidden: "{title}, {range}: {pct}, amounts hidden",
  donutAria: "Allocation: {list}",
};

/** At most two day drivers in “Treiber heute: AMZN, GOOG”. */
export const UEBERSICHT_DAY_DRIVERS_MAX = 2;

export type UebersichtDeltaTone = "gain" | "loss" | "flat";

export type UebersichtRangeSummary = {
  windowId: BridgeNetWorthWindow;
  /** First plotted day when the record starts later than the window name. */
  sinceYmd: string | null;
  startValue: number;
  endValue: number;
  /** End − start of the plotted series (same levels as the chip %). */
  amount: number;
  pct: number | null;
};

/** Selected range: first and last plotted level, and the chip %. */
export function summarizeUebersichtRange(
  trend: BridgeNetWorthTrend,
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): UebersichtRangeSummary | null {
  const visible = sliceBridgeNetWorthTrend(trend, windowId, todayYmd);
  const plot = bridgeNetWorthPlotValues(visible);
  if (plot.length < 2) return null;
  const startValue = plot[0];
  const endValue = plot[plot.length - 1];
  if (
    startValue == null ||
    endValue == null ||
    !Number.isFinite(startValue) ||
    !Number.isFinite(endValue)
  ) {
    return null;
  }
  const recordStart = bridgeNetWorthRecordStartDate(trend, windowId, todayYmd);
  const sparse30d =
    windowId === "30d" && isBridgeNetWorthTrendSparse(plot.length);
  const sinceYmd =
    recordStart ?? (sparse30d ? (visible.trendDates[0] ?? null) : null);
  return {
    windowId,
    sinceYmd,
    startValue,
    endValue,
    amount: endValue - startValue,
    pct: visible.trendPct,
  };
}

/** “30 Tage” · “seit Jahresbeginn” · “1 Jahr” · “seit 01.07.2026”. */
export function formatUebersichtRangeLabel(
  summary: Pick<UebersichtRangeSummary, "windowId" | "sinceYmd">,
  copy: UebersichtCopy,
  formatLocale?: string,
): string {
  if (summary.sinceYmd) {
    return formatMessage(copy.since, {
      date: formatDate(summary.sinceYmd, formatLocale),
    });
  }
  if (summary.windowId === "ytd") return copy.rangeYtd;
  if (summary.windowId === "1y") return copy.range1y;
  return copy.range30d;
}

/**
 * Range chip when history starts later: line 1’s `range.since` string with
 * the first letter upper-cased for the locale — “Seit 01.07.2026”,
 * “Since 01.07.2026”, “Από 01.07.2026”. One key, so line 1 and chip match.
 */
export function formatUebersichtSinceChip(
  copy: Pick<UebersichtCopy, "since">,
  dateLabel: string,
  locale?: string,
): string {
  const text = formatMessage(copy.since, { date: dateLabel });
  const first = text.codePointAt(0);
  if (first == null) return text;
  const head = String.fromCodePoint(first);
  return `${head.toLocaleUpperCase(locale)}${text.slice(head.length)}`;
}

/**
 * Tone from what the reader sees. The sign comes from the same Intl
 * formatting as the printed % (exceptZero, half-expand), so −0,05 prints
 * “−0,1 %” with ▼ and a % that prints as 0,0 is flat.
 */
export function uebersichtDeltaTone(
  pct: number | null | undefined,
  amount?: number | null,
): UebersichtDeltaTone {
  if (pct != null && Number.isFinite(pct)) {
    const printed = formatSignedDeltaPct(pct, "de-DE");
    if (printed.startsWith("+")) return "gain";
    if (printed.startsWith("\u2212")) return "loss";
    return "flat";
  }
  const basis =
    amount != null && Number.isFinite(amount) ? Math.round(amount) : 0;
  if (basis > 0) return "gain";
  if (basis < 0) return "loss";
  return "flat";
}

/**
 * Signed one-decimal % for the header (`signDisplay: "exceptZero"`,
 * PREMIUM-PASS §2.1): `+0,2 %`, `−5,4 %`, and a value that rounds to zero
 * reads `0,0 %` — no ± and no arrow.
 */
export function formatUebersichtDeltaPct(
  pct: number | null | undefined,
  formatLocale?: string,
): string | null {
  if (pct == null || !Number.isFinite(pct)) return null;
  const text = formatSignedDeltaPct(pct, formatLocale);
  return text;
}

/** Signed whole-unit amount for the header (Intl, exceptZero). */
export function formatUebersichtDeltaAmount(
  amount: number | null | undefined,
  currency: string,
  formatLocale?: string,
): string | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  return formatSignedDeltaMoney(amount, currency, formatLocale);
}

/** Text before and after `{tickers}`, so tickers can stay links. */
export function splitUebersichtDriversTemplate(template: string): {
  before: string;
  after: string;
} {
  const marker = "{tickers}";
  const at = template.indexOf(marker);
  if (at < 0) return { before: `${template} `, after: "" };
  return {
    before: template.slice(0, at),
    after: template.slice(at + marker.length),
  };
}

export function formatUebersichtDriversLine(
  template: string,
  symbols: readonly string[],
): string | null {
  const shown = symbols
    .map((symbol) => symbol.trim())
    .filter(Boolean)
    .slice(0, UEBERSICHT_DAY_DRIVERS_MAX);
  if (shown.length === 0) return null;
  return formatMessage(template, { tickers: shown.join(", ") });
}

/**
 * Chart name: “Vermögensverlauf, 30 Tage: von 320.000 € auf 303.360 € (−5,2 %)”.
 * Hidden amounts: “Vermögensverlauf, 30 Tage: −5,2 %, Beträge ausgeblendet”.
 */
export function formatUebersichtChartAria(params: {
  copy: UebersichtCopy;
  rangeLabel: string;
  startValue: number;
  endValue: number;
  pct: number | null;
  currency: string;
  formatLocale?: string;
  amountsHidden: boolean;
}): string {
  const pct = formatUebersichtDeltaPct(params.pct, params.formatLocale) ?? "—";
  if (params.amountsHidden) {
    return formatMessage(params.copy.chartAriaHidden, {
      title: params.copy.chartTitle,
      range: params.rangeLabel,
      pct,
    });
  }
  return formatMessage(params.copy.chartAria, {
    title: params.copy.chartTitle,
    range: params.rangeLabel,
    start: formatMoney(
      params.startValue,
      params.currency,
      false,
      params.formatLocale,
    ),
    end: formatMoney(
      params.endValue,
      params.currency,
      false,
      params.formatLocale,
    ),
    pct,
  });
}

/** Donut name: every segment with its share, never an amount. */
export function formatUebersichtDonutAria(params: {
  copy: UebersichtCopy;
  slices: readonly { label: string; pct: number }[];
  formatLocale?: string;
}): string {
  const list = params.slices
    .filter((slice) => Number.isFinite(slice.pct))
    .map(
      (slice) =>
        `${slice.label} ${formatPercentPoints(slice.pct, params.formatLocale, 0)}`,
    )
    .join(", ");
  return formatMessage(params.copy.donutAria, { list });
}
