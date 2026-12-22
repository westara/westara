/**
 * Client-safe Bridge cashflow trend — 6-month and year signed bars, YTD, and top spend.
 * Pure numbers only; UI localizes labels.
 */

import {
  BRIDGE_CASHFLOW_MIN_SIGNAL_EUR,
  hasBridgeCashflowActiveSignal,
} from "@/lib/captain/bridge/bridge-cashflow-overview-shared";
import {
  type BudgetEntryRow,
  buildMonthlyTrend,
  monthLabel,
  spendProgressPct,
} from "@/lib/captain/budget/budget-shared";

/** Finite number or 0 — preserves sign (refunds / signed nets). */
function finiteOrZero(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return value;
}

/** Non-negative magnitude for bars (refunds still count as activity). */
function magnitude(value: number): number {
  return Math.abs(value);
}

/** Rolling 6-month slice on the signed-saldo tile. */
export const BRIDGE_CASHFLOW_TREND_MONTHS = 6;

/** Payload length — calendar year + trailing 6m, sliced on the client. */
export const BRIDGE_CASHFLOW_TREND_YEAR_MONTHS = 12;

/** Need at least two months with actuals before showing a window. */
export const BRIDGE_CASHFLOW_TREND_MIN_SIGNAL_MONTHS = 2;

export const BRIDGE_CASHFLOW_TREND_WINDOWS = ["6m", "year"] as const;
/** `month` is the daily current-month chip. 6m and year stay signed saldo bars. */
export type BridgeCashflowTrendWindow =
  | "month"
  | (typeof BRIDGE_CASHFLOW_TREND_WINDOWS)[number];
export const BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT: BridgeCashflowTrendWindow =
  "6m";

export const BRIDGE_CASHFLOW_TREND_WINDOW_STORAGE_KEY =
  "captain.bridge.cashflow.trend.window";
const BRIDGE_CASHFLOW_TREND_WINDOW_CHANGE_EVENT =
  "captain-bridge-cashflow-trend-window-change";

let memoryTrendWindowPreference: string | null = null;

/** ViewBox for the inner 6-month signed-bar plot (Tokens-card scale, not a hero). */
export const BRIDGE_CASHFLOW_TREND_VIEW_W = 168;
export const BRIDGE_CASHFLOW_TREND_VIEW_H = 56;
export const BRIDGE_CASHFLOW_TREND_PAD = {
  left: 1,
  right: 1,
  top: 4,
  bottom: 4,
} as const;

/** Hairline tick so a zero-net month still occupies its slot. */
export const BRIDGE_CASHFLOW_TREND_ZERO_TICK = 1.25;

/** One month in the compact multi-month signed-saldo tile. */
export type BridgeCashflowTrendPoint = {
  year: number;
  month: number;
  /** Short month label (locale-aware). */
  label: string;
  incomeActual: number;
  expenseActual: number;
  netActual: number;
};

/** gold = surplus · muted = closed deficit · partial = open current month. */
export type BridgeCashflowTrendBarTone = "gold" | "muted" | "partial";

export type BridgeCashflowTrendPad = {
  left: number;
  right: number;
  top: number;
  bottom: number;
};

/** One signed bar + full-column hit target in the inner tile plot. */
export type BridgeCashflowTrendBar = {
  index: number;
  year: number;
  month: number;
  label: string;
  netActual: number;
  incomeActual: number;
  expenseActual: number;
  tone: BridgeCashflowTrendBarTone;
  x: number;
  y: number;
  width: number;
  height: number;
  hitX: number;
  hitY: number;
  hitWidth: number;
  hitHeight: number;
};

export type BridgeCashflowTrendPlot = {
  width: number;
  height: number;
  zeroY: number;
  bars: BridgeCashflowTrendBar[];
};

/**
 * Current-month top spend (+ optional MoM chip). The cashflow card uses top
 * spend as an inner tile; MoM is not rendered on this card.
 */
export type BridgeCashflowNarrative = {
  year: number;
  month: number;
  topExpenseCategory: string | null;
  topExpenseActual: number | null;
  /** Pre-built encouraging chip; null when thin / not encouraging. */
  monthOverMonthChip: string | null;
  /**
   * When false, skip MoM (e.g. household overview already shows it).
   * Default true when omitted.
   */
  showMonthOverMonth?: boolean;
};

/** Inner-tile payload for Top spend → /budget/spend. */
export type BridgeCashflowTopSpendTile = {
  category: string;
  amount: number;
};

/**
 * Year-to-date cashflow through asOf month (profile calendar year).
 * Independent of This · Last — anchors the “situation” number.
 */
export type BridgeCashflowYtdSnapshot = {
  year: number;
  /** Inclusive end month (1–12) of the YTD window. */
  throughMonth: number;
  incomeActual: number;
  expenseActual: number;
  netActual: number;
  /** YTD expense plan (Jan…throughMonth); 0 when none. */
  expensePlanned: number;
  /**
   * YTD spend as % of YTD expense plan (capped 200 via spendProgressPct).
   * Null when there is no expense plan in the window.
   */
  expenseSpentPct: number | null;
  /** Months in the year (≤ throughMonth) with income or spend signal. */
  monthsWithSignal: number;
  /** Actuals year-all deep link. */
  href: string;
};

/** One month of actuals (+ optional plan) for YTD rollup. */
export type BridgeCashflowYtdMonthActuals = {
  incomeActual: number;
  expenseActual: number;
  /** Expense planned for that month; omitted/0 when no plan line. */
  expensePlanned?: number;
};

export function parseBridgeCashflowTrendWindow(
  value: string | null | undefined,
): BridgeCashflowTrendWindow | null {
  if (value === "month" || value === "6m" || value === "year") return value;
  return null;
}

export function readBridgeCashflowTrendWindow(): BridgeCashflowTrendWindow {
  if (typeof window === "undefined") {
    return BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT;
  }
  try {
    const fromStorage = parseBridgeCashflowTrendWindow(
      window.localStorage.getItem(BRIDGE_CASHFLOW_TREND_WINDOW_STORAGE_KEY),
    );
    if (fromStorage != null) return fromStorage;
  } catch {
    /* private mode / quota */
  }
  return (
    parseBridgeCashflowTrendWindow(memoryTrendWindowPreference) ??
    BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT
  );
}

export function subscribeBridgeCashflowTrendWindow(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_CASHFLOW_TREND_WINDOW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(
      BRIDGE_CASHFLOW_TREND_WINDOW_CHANGE_EVENT,
      handler,
    );
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeCashflowTrendWindow(
  windowId: BridgeCashflowTrendWindow,
): void {
  if (typeof window === "undefined") return;
  memoryTrendWindowPreference = windowId;
  try {
    window.localStorage.setItem(
      BRIDGE_CASHFLOW_TREND_WINDOW_STORAGE_KEY,
      windowId,
    );
  } catch {
    /* private mode / quota */
  }
  window.dispatchEvent(new Event(BRIDGE_CASHFLOW_TREND_WINDOW_CHANGE_EVENT));
}

/** Calendar months ending at asOf, oldest first (length = count). */
export function listBudgetPeriodsEndingAt(
  asOfYear: number,
  asOfMonth: number,
  count: number,
): Array<{ year: number; month: number }> {
  const n = Math.max(0, Math.floor(count));
  const out: Array<{ year: number; month: number }> = [];
  let year = asOfYear;
  let month = asOfMonth;
  for (let i = 0; i < n; i++) {
    out.unshift({ year, month });
    month -= 1;
    if (month < 1) {
      month = 12;
      year -= 1;
    }
  }
  return out;
}

export function bridgeCashflowTrendPeriodKey(
  year: number,
  month: number,
): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Build a regular N-month net series ending at asOf.
 * Returns [] when fewer than BRIDGE_CASHFLOW_TREND_MIN_SIGNAL_MONTHS have actuals.
 */
export function buildBridgeCashflowTrendPoints(input: {
  asOfYear: number;
  asOfMonth: number;
  /** Lookup income/expense actuals by `YYYY-MM` key. */
  monthlyActuals: ReadonlyMap<
    string,
    { incomeActual: number; expenseActual: number }
  >;
  formatLocale?: string;
  maxMonths?: number;
}): BridgeCashflowTrendPoint[] {
  const maxMonths = input.maxMonths ?? BRIDGE_CASHFLOW_TREND_YEAR_MONTHS;
  const locale = input.formatLocale ?? "en";
  const periods = listBudgetPeriodsEndingAt(
    input.asOfYear,
    input.asOfMonth,
    maxMonths,
  );

  const points: BridgeCashflowTrendPoint[] = periods.map(({ year, month }) => {
    const key = bridgeCashflowTrendPeriodKey(year, month);
    const raw = input.monthlyActuals.get(key);
    const incomeActual = magnitude(finiteOrZero(raw?.incomeActual));
    const expenseActual = magnitude(finiteOrZero(raw?.expenseActual));
    return {
      year,
      month,
      label: monthLabel(month, locale),
      incomeActual,
      expenseActual,
      netActual: incomeActual - expenseActual,
    };
  });

  const signalMonths = points.filter((p) =>
    hasBridgeCashflowActiveSignal(p.incomeActual, p.expenseActual),
  ).length;
  if (signalMonths < BRIDGE_CASHFLOW_TREND_MIN_SIGNAL_MONTHS) {
    return [];
  }
  return points;
}

/**
 * Aggregate budget entry rows into a compact Bridge cashflow trend.
 * Pure — safe for server snapshot builders.
 */
export function buildBridgeCashflowTrendFromBudgetRows(
  rows: BudgetEntryRow[],
  asOfYear: number,
  asOfMonth: number,
  formatLocale = "en",
  maxMonths = BRIDGE_CASHFLOW_TREND_YEAR_MONTHS,
): BridgeCashflowTrendPoint[] {
  const periods = listBudgetPeriodsEndingAt(asOfYear, asOfMonth, maxMonths);
  const years = new Set(periods.map((p) => p.year));
  const monthlyActuals = new Map<
    string,
    { incomeActual: number; expenseActual: number }
  >();

  for (const year of years) {
    for (const point of buildMonthlyTrend(rows, year, formatLocale)) {
      monthlyActuals.set(
        bridgeCashflowTrendPeriodKey(point.year, point.month),
        {
          incomeActual: point.incomeActual,
          expenseActual: point.actual,
        },
      );
    }
  }

  return buildBridgeCashflowTrendPoints({
    asOfYear,
    asOfMonth,
    monthlyActuals,
    formatLocale,
    maxMonths,
  });
}

/** Calendar-year slice (Jan…asOf) or trailing 6 months. Independent of This · Last. */
export function sliceBridgeCashflowTrendPoints(
  points: readonly BridgeCashflowTrendPoint[],
  windowId: BridgeCashflowTrendWindow,
): BridgeCashflowTrendPoint[] {
  if (points.length === 0 || windowId === "month") return [];
  if (windowId === "6m") {
    return [...points.slice(-BRIDGE_CASHFLOW_TREND_MONTHS)];
  }
  const asOfYear = points[points.length - 1]?.year;
  if (asOfYear == null) return [];
  return points.filter((point) => point.year === asOfYear);
}

export function bridgeCashflowTrendWindowHasSeries(
  points: readonly BridgeCashflowTrendPoint[],
  windowId: BridgeCashflowTrendWindow,
): boolean {
  const sliced = sliceBridgeCashflowTrendPoints(points, windowId);
  if (sliced.length < 2) return false;
  const signalMonths = sliced.filter((point) =>
    hasBridgeCashflowActiveSignal(point.incomeActual, point.expenseActual),
  ).length;
  return signalMonths >= BRIDGE_CASHFLOW_TREND_MIN_SIGNAL_MONTHS;
}

function bridgeCashflowTrendSignalKey(
  points: readonly BridgeCashflowTrendPoint[],
): string {
  return points
    .filter((point) =>
      hasBridgeCashflowActiveSignal(point.incomeActual, point.expenseActual),
    )
    .map((point) => bridgeCashflowTrendPeriodKey(point.year, point.month))
    .join("|");
}

/**
 * Windows worth offering as chips. A longer range is omitted when its
 * signal months match a shorter one (e.g. year ≡ 6m on a new book).
 */
export function listBridgeCashflowTrendWindows(
  points: readonly BridgeCashflowTrendPoint[],
): BridgeCashflowTrendWindow[] {
  const listed: BridgeCashflowTrendWindow[] = [];
  const seen = new Set<string>();
  for (const windowId of BRIDGE_CASHFLOW_TREND_WINDOWS) {
    if (!bridgeCashflowTrendWindowHasSeries(points, windowId)) continue;
    const key = bridgeCashflowTrendSignalKey(
      sliceBridgeCashflowTrendPoints(points, windowId),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    listed.push(windowId);
  }
  return listed;
}

/**
 * Chips on the household chart. Monat leads when this period has daily spend.
 * 6m / year stay omitted when they would repeat a shorter window.
 */
export function listBridgeCashflowChartWindows(
  points: readonly BridgeCashflowTrendPoint[],
  monthAvailable: boolean,
): BridgeCashflowTrendWindow[] {
  const listed = listBridgeCashflowTrendWindows(points);
  return monthAvailable ? ["month", ...listed] : listed;
}

export function resolveBridgeCashflowTrendWindow(
  stored: BridgeCashflowTrendWindow | null,
  available: readonly BridgeCashflowTrendWindow[],
): BridgeCashflowTrendWindow {
  if (available.length === 0) return BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT;
  if (stored != null && available.includes(stored)) return stored;
  if (available.includes(BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT)) {
    return BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT;
  }
  return available[0] ?? BRIDGE_CASHFLOW_TREND_WINDOW_DEFAULT;
}

/**
 * Spark tone from first → last **signal** month net (improving surplus = up).
 * Ignores zero-filled empty months so sparse history does not bias toward “up”.
 */
export function bridgeCashflowTrendDirection(
  points: readonly BridgeCashflowTrendPoint[],
): "up" | "down" | "flat" {
  const signal = points.filter((p) =>
    hasBridgeCashflowActiveSignal(p.incomeActual, p.expenseActual),
  );
  if (signal.length < 2) return "flat";
  const first = signal[0]?.netActual ?? 0;
  const last = signal[signal.length - 1]?.netActual ?? 0;
  const delta = last - first;
  if (Math.abs(delta) < BRIDGE_CASHFLOW_MIN_SIGNAL_EUR) return "flat";
  return delta > 0 ? "up" : "down";
}

export function bridgeCashflowTrendBarTone(
  netActual: number,
  options?: { partial?: boolean },
): BridgeCashflowTrendBarTone {
  if (options?.partial) return "partial";
  if (!Number.isFinite(netActual) || netActual === 0) return "muted";
  return netActual > 0 ? "gold" : "muted";
}

/** Hover / focus caption — month label + already-formatted signed net. */
export function bridgeCashflowTrendBarCaption(
  label: string,
  signedNet: string,
): string {
  const month = label.trim();
  const net = signedNet.trim();
  if (!month) return net;
  if (!net) return month;
  return `${month} ${net}`;
}

/** Nearest month column for hover / tap on the signed-bar plot. */
export function nearestBridgeCashflowTrendBarIndex(
  bars: readonly BridgeCashflowTrendBar[],
  viewX: number,
): number | null {
  if (bars.length === 0 || !Number.isFinite(viewX)) return null;
  let best = 0;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const bar of bars) {
    const cx = bar.hitX + bar.hitWidth / 2;
    const dist = Math.abs(viewX - cx);
    if (dist < bestDist) {
      bestDist = dist;
      best = bar.index;
    }
  }
  return best;
}

function roundPlot(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Signed monthly bars of netActual around a dashed zero baseline.
 * Height encodes |net| only — no income/spend overlay.
 */
export function buildBridgeCashflowTrendPlot(
  points: readonly BridgeCashflowTrendPoint[],
  width = BRIDGE_CASHFLOW_TREND_VIEW_W,
  height = BRIDGE_CASHFLOW_TREND_VIEW_H,
  pad: BridgeCashflowTrendPad = BRIDGE_CASHFLOW_TREND_PAD,
  /**
   * Open calendar month — hatched/lighter partial bar (surplus still gold fill
   * with hatch overlay in CSS).
   */
  partialMonth: { year: number; month: number } | null = null,
): BridgeCashflowTrendPlot | null {
  if (points.length < 2) return null;

  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  if (plotW <= 0 || plotH <= 0) return null;

  let maxPos = 0;
  let maxNeg = 0;
  for (const point of points) {
    const net = Number.isFinite(point.netActual) ? point.netActual : 0;
    if (net > maxPos) maxPos = net;
    if (-net > maxNeg) maxNeg = -net;
  }

  let zeroY: number;
  let posPx: number;
  let negPx: number;
  if (maxPos === 0 && maxNeg === 0) {
    zeroY = pad.top + plotH / 2;
    posPx = plotH / 2;
    negPx = plotH / 2;
  } else if (maxNeg === 0) {
    zeroY = pad.top + plotH;
    posPx = plotH;
    negPx = 0;
  } else if (maxPos === 0) {
    zeroY = pad.top;
    posPx = 0;
    negPx = plotH;
  } else {
    const total = maxPos + maxNeg;
    posPx = (maxPos / total) * plotH;
    negPx = plotH - posPx;
    zeroY = pad.top + posPx;
  }

  const n = points.length;
  const slotW = plotW / n;
  const barW = Math.min(Math.max(4, slotW * 0.72), 20, slotW * 0.88);
  const barOffset = (slotW - barW) / 2;
  const zeroTick = BRIDGE_CASHFLOW_TREND_ZERO_TICK;

  const bars: BridgeCashflowTrendBar[] = points.map((point, index) => {
    const net = Number.isFinite(point.netActual) ? point.netActual : 0;
    let barH: number;
    if (net === 0) {
      barH = zeroTick;
    } else if (net > 0) {
      barH = maxPos > 0 && posPx > 0 ? (net / maxPos) * posPx : zeroTick;
    } else {
      barH = maxNeg > 0 && negPx > 0 ? (-net / maxNeg) * negPx : zeroTick;
    }
    const x = pad.left + index * slotW + barOffset;
    const y = net > 0 ? zeroY - barH : net < 0 ? zeroY : zeroY - barH / 2;
    return {
      index,
      year: point.year,
      month: point.month,
      label: point.label,
      netActual: net,
      incomeActual: point.incomeActual,
      expenseActual: point.expenseActual,
      tone: bridgeCashflowTrendBarTone(net, {
        partial:
          partialMonth != null &&
          point.year === partialMonth.year &&
          point.month === partialMonth.month,
      }),
      x: roundPlot(x),
      y: roundPlot(y),
      width: roundPlot(barW),
      height: roundPlot(barH),
      hitX: roundPlot(pad.left + index * slotW),
      hitY: 0,
      hitWidth: roundPlot(slotW),
      hitHeight: roundPlot(height),
    };
  });

  return {
    width,
    height,
    zeroY: roundPlot(zeroY),
    bars,
  };
}

/** Whether narrative has anything to render. */
export function hasBridgeCashflowNarrativeSignal(
  narrative: BridgeCashflowNarrative | null | undefined,
): boolean {
  if (!narrative) return false;
  const showMom = narrative.showMonthOverMonth !== false;
  const mom =
    showMom && narrative.monthOverMonthChip?.trim()
      ? narrative.monthOverMonthChip.trim()
      : null;
  const cat = narrative.topExpenseCategory?.trim() ?? "";
  const hasTop =
    cat.length > 0 &&
    narrative.topExpenseActual != null &&
    Number.isFinite(narrative.topExpenseActual) &&
    narrative.topExpenseActual > 0;
  return Boolean(mom || hasTop);
}

/**
 * YTD net only when it aggregates at least two months with actuals.
 * Avoids duplicating the month Net KPI (January, or single-signal late starts).
 */
export function shouldShowBridgeCashflowYtd(
  ytd: BridgeCashflowYtdSnapshot | null | undefined,
): boolean {
  if (!ytd) return false;
  if (!hasBridgeCashflowActiveSignal(ytd.incomeActual, ytd.expenseActual)) {
    return false;
  }
  return ytd.monthsWithSignal >= 2;
}

type BridgeCashflowTopSpendSource = {
  topExpenseCategory?: string | null;
  topExpenseActual?: number | null;
};

/** Top-spend inner tile — category + amount when the month has a leader. */
export function resolveBridgeCashflowTopSpendTile(
  source: BridgeCashflowTopSpendSource | null | undefined,
): BridgeCashflowTopSpendTile | null {
  if (!source) return null;
  const category = source.topExpenseCategory?.trim() ?? "";
  const amount = source.topExpenseActual;
  if (
    category.length === 0 ||
    amount == null ||
    !Number.isFinite(amount) ||
    amount <= 0
  ) {
    return null;
  }
  return { category, amount };
}

/** Show Top spend for This and Last when that snapshot month has a leader. */
export function bridgeCashflowShowTopSpendTile(
  source: BridgeCashflowTopSpendSource | null | undefined,
): boolean {
  return resolveBridgeCashflowTopSpendTile(source) != null;
}

/**
 * Sum income/spend actuals (+ expense plan) for Jan…throughMonth of `year`.
 * Returns null when nothing countable exists in the window.
 */
export function buildBridgeCashflowYtdSnapshot(input: {
  year: number;
  throughMonth: number;
  monthlyActuals: ReadonlyMap<string, BridgeCashflowYtdMonthActuals>;
}): BridgeCashflowYtdSnapshot | null {
  const through = Math.min(12, Math.max(1, Math.floor(input.throughMonth)));
  let incomeActual = 0;
  let expenseActual = 0;
  let expensePlanned = 0;
  let monthsWithSignal = 0;

  for (let month = 1; month <= through; month++) {
    const raw = input.monthlyActuals.get(
      bridgeCashflowTrendPeriodKey(input.year, month),
    );
    const income = magnitude(finiteOrZero(raw?.incomeActual));
    const expense = magnitude(finiteOrZero(raw?.expenseActual));
    const planned = magnitude(finiteOrZero(raw?.expensePlanned));
    if (hasBridgeCashflowActiveSignal(income, expense)) {
      monthsWithSignal += 1;
    }
    incomeActual += income;
    expenseActual += expense;
    expensePlanned += planned;
  }

  if (!hasBridgeCashflowActiveSignal(incomeActual, expenseActual)) {
    return null;
  }

  return {
    year: input.year,
    throughMonth: through,
    incomeActual,
    expenseActual,
    netActual: incomeActual - expenseActual,
    expensePlanned,
    expenseSpentPct: spendProgressPct(expenseActual, expensePlanned),
    monthsWithSignal,
    href: `/budget/spend?year=${input.year}`,
  };
}

/** Aggregate YTD from budget entry rows (server snapshot builders). */
export function buildBridgeCashflowYtdFromBudgetRows(
  rows: BudgetEntryRow[],
  year: number,
  throughMonth: number,
  formatLocale = "en",
): BridgeCashflowYtdSnapshot | null {
  const monthlyActuals = new Map<string, BridgeCashflowYtdMonthActuals>();
  for (const point of buildMonthlyTrend(rows, year, formatLocale)) {
    if (point.month > throughMonth) continue;
    monthlyActuals.set(bridgeCashflowTrendPeriodKey(point.year, point.month), {
      incomeActual: point.incomeActual,
      expenseActual: point.actual,
      expensePlanned: point.planned,
    });
  }
  return buildBridgeCashflowYtdSnapshot({
    year,
    throughMonth,
    monthlyActuals,
  });
}

export type BridgeCashflowTrendSummary = {
  best: BridgeCashflowTrendPoint;
  worst: BridgeCashflowTrendPoint;
  /** Mean Saldo of the closed months shown. */
  average: number;
  /** Closed months behind the three figures. */
  months: number;
};

/**
 * One line under the Saldo chart (Haushalt dashboard, 2026-12-21:
 * easy to scan): the best and the weakest month and the average. The open
 * month is left out, it is not finished. Null below two closed months.
 */
export function bridgeCashflowTrendSummary(
  points: readonly BridgeCashflowTrendPoint[],
  partialMonth: { year: number; month: number } | null = null,
): BridgeCashflowTrendSummary | null {
  const closed = points.filter(
    (point) =>
      Number.isFinite(point.netActual) &&
      !(
        partialMonth != null &&
        point.year === partialMonth.year &&
        point.month === partialMonth.month
      ),
  );
  if (closed.length < 2) return null;
  let best = closed[0] as BridgeCashflowTrendPoint;
  let worst = best;
  let sum = 0;
  for (const point of closed) {
    if (point.netActual > best.netActual) best = point;
    if (point.netActual < worst.netActual) worst = point;
    sum += point.netActual;
  }
  return { best, worst, average: sum / closed.length, months: closed.length };
}
