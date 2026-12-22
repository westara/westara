/**
 * Month wealth identity for Übersicht GESAMT.
 * Δ net worth = investment MTM + income − spend + valuta + coverage + residual.
 * Valuta is Giro Abrechnung this month for last month's trades.
 * Coverage is a start-snapshot hole (unexplained invested jump, no trades overnight).
 * Residual is required so leftover cash AIS / new lots never masquerade as markets.
 */

import {
  BRIDGE_DAY_DRIVER_MIN_ABS,
  BRIDGE_DAY_DRIVER_MIN_AUM_SHARE,
  estimateMoverContribution,
} from "@/lib/captain/bridge/bridge-shared";
import { addIsoUtcDays } from "@/lib/captain/bridge/pending-settlement-shared";

export const MONTH_WEALTH_RESIDUAL_MIN_ABS = 25;
export const MONTH_WEALTH_RESIDUAL_MIN_AUM_SHARE = 0.001;
/** First in-month snapshot must land this close to month-start to count as coverage. */
export const MONTH_WEALTH_COVERAGE_MAX_DAYS = 2;
export const MONTH_WEALTH_LOT_CITATION_MAX = 8;

export type MonthWealthResidualKind = "none" | "cash_in" | "new_lots" | "mixed";

export type MonthWealthValutaTrade = {
  symbol: string;
  date: string;
};

export type MonthWealthLotKind = "buy" | "sell" | "opening";

export type MonthWealthLotCitation = {
  symbol: string;
  date: string;
  amount: number;
  kind: MonthWealthLotKind;
};

export type MonthWealthCoverage = {
  amount: number;
  from: string;
  to: string;
};

export type MonthWealthChange = {
  year: number;
  month: number;
  netWorth: number;
  monthDelta: number;
  investmentPnl: number;
  income: number;
  expense: number;
  /**
   * Giro settlement this month for logbook trades dated last month.
   * Buy negative (cash left), sell positive.
   */
  valuta: number;
  /** 1–2 symbols that booked as Valuta; empty when none. */
  valutaTrades: MonthWealthValutaTrade[];
  /**
   * Start-snapshot hole: first in-month invested books minus prior,
   * after overnight holdings MTM (already in Markets) and cash Δ.
   */
  coverage: number;
  coverageFrom: string | null;
  coverageTo: string | null;
  residual: number;
  residualKind: MonthWealthResidualKind;
  /** In-month buys / openings that explain leftover Rest; empty when none. */
  residualLots: MonthWealthLotCitation[];
  snapshotStartDate: string | null;
  snapshotStartAum: number | null;
  snapshotEndDate: string | null;
  snapshotEndAum: number | null;
  /** 1–2 symbols that drove investment MTM; empty when quiet. */
  investmentDrivers: string[];
  /** Economic realized this month (sold vs month-start or buy). */
  investmentRealizedPnl: number;
};

export type MonthWealthPositionInput = {
  symbol: string;
  marketValue: number;
  lastPrice: number;
  startPrice: number | null;
};

export type MonthWealthResidualSplit = {
  unexplainedCash: number;
  unexplainedInvested: number;
};

export type MonthWealthBuildInput = {
  year: number;
  month: number;
  netWorth: number;
  /** AUM now − AUM on month-start snapshot. When unknown, pass the identity sum. */
  monthDelta: number;
  income: number;
  expense: number;
  positions: readonly MonthWealthPositionInput[];
  /** Giro Abrechnung this month for last month's trades. */
  valuta?: number | null;
  valutaTrades?: readonly MonthWealthValutaTrade[] | null;
  /** Start-snapshot hole after overnight MTM and cash Δ. */
  coverage?: number | null;
  coverageFrom?: string | null;
  coverageTo?: string | null;
  residualLots?: readonly MonthWealthLotCitation[] | null;
  snapshotStartDate?: string | null;
  snapshotStartAum?: number | null;
  snapshotEndDate?: string | null;
  snapshotEndAum?: number | null;
  /** Sum of in-month buy/opening notionals — classifies Rest when cash split is missing. */
  lotNotional?: number | null;
  /** Current cash AUM. With priorCashAum, residual kind uses the cash/invested split. */
  cashAum?: number | null;
  priorCashAum?: number | null;
  /**
   * Lot-true economic month P&L. When set, replaces current-qty MTM from
   * `positions` (still used as a driver fallback).
   */
  investmentPnl?: number | null;
  investmentDrivers?: readonly string[] | null;
  /** Economic realized (sold this month vs month-start or buy). */
  investmentRealizedPnl?: number | null;
};

export function money2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function monthStartIso(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/** Position month P&L from a mark that is already after the move. */
export function estimatePositionMonthPnl(
  position: MonthWealthPositionInput,
): number {
  const { marketValue, lastPrice, startPrice } = position;
  if (
    !Number.isFinite(marketValue) ||
    !Number.isFinite(lastPrice) ||
    startPrice == null ||
    !Number.isFinite(startPrice) ||
    marketValue <= 0 ||
    lastPrice <= 0 ||
    startPrice <= 0
  ) {
    return 0;
  }
  const changePct = ((lastPrice - startPrice) / startPrice) * 100;
  return estimateMoverContribution({ marketValue, changePct });
}

/**
 * Cash Δ vs Actuals, invested Δ vs mark-to-market.
 * Null when a prior snapshot has no cash/invested split.
 */
export function monthWealthResidualSplit(input: {
  cashAum: number | null | undefined;
  priorCashAum: number | null | undefined;
  monthDelta: number;
  investmentPnl: number;
  income: number;
  expense: number;
  valuta?: number;
  coverage?: number;
}): MonthWealthResidualSplit | null {
  if (
    input.cashAum == null ||
    input.priorCashAum == null ||
    !Number.isFinite(input.cashAum) ||
    !Number.isFinite(input.priorCashAum)
  ) {
    return null;
  }
  const cashDelta = money2(input.cashAum - input.priorCashAum);
  const investedDelta = money2(input.monthDelta - cashDelta);
  const valuta = money2(input.valuta ?? 0);
  const coverage = money2(input.coverage ?? 0);
  return {
    unexplainedCash: money2(
      cashDelta - (input.income - input.expense + valuta),
    ),
    unexplainedInvested: money2(investedDelta - input.investmentPnl - coverage),
  };
}

export function monthWealthMaterialFloor(netWorth: number): number {
  return Math.max(
    MONTH_WEALTH_RESIDUAL_MIN_ABS,
    Math.max(0, netWorth) * MONTH_WEALTH_RESIDUAL_MIN_AUM_SHARE,
  );
}

export function shouldShowMonthWealthValuta(
  change: Pick<MonthWealthChange, "valuta" | "netWorth">,
): boolean {
  return (
    Number.isFinite(change.valuta) &&
    Math.abs(change.valuta) >= monthWealthMaterialFloor(change.netWorth)
  );
}

export function shouldShowMonthWealthCoverage(
  change: Pick<MonthWealthChange, "coverage" | "netWorth">,
): boolean {
  return (
    Number.isFinite(change.coverage) &&
    Math.abs(change.coverage) >= monthWealthMaterialFloor(change.netWorth)
  );
}

export function isoDayOrNull(value: string | null | undefined): string | null {
  const day = value?.trim().slice(0, 10) ?? "";
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null;
}

function finiteOrNull(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) ? value : null;
}

/** Invested jump across the overnight window; cash Δ is not a books hole. */
export function monthWealthCoverageLevelJump(input: {
  priorAum: number;
  firstAum: number;
  priorCashAum?: number | null;
  firstCashAum?: number | null;
  priorInvestedAum?: number | null;
  firstInvestedAum?: number | null;
}): number {
  const priorInvested = finiteOrNull(input.priorInvestedAum);
  const firstInvested = finiteOrNull(input.firstInvestedAum);
  if (priorInvested != null && firstInvested != null) {
    return money2(firstInvested - priorInvested);
  }
  const total = money2(input.firstAum - input.priorAum);
  const priorCash = finiteOrNull(input.priorCashAum);
  const firstCash = finiteOrNull(input.firstCashAum);
  if (priorCash != null && firstCash != null) {
    return money2(total - (firstCash - priorCash));
  }
  return total;
}

/** Date/trade/AUM gates for a start-snapshot hole — no amount yet. */
export function monthWealthCoverageWindow(input: {
  priorDate: string;
  firstDate: string;
  monthStart: string;
  hasMaterialTradesBetween: boolean;
  priorAum: number;
  firstAum: number;
}): { priorDate: string; firstDate: string } | null {
  const priorDate = isoDayOrNull(input.priorDate);
  const firstDate = isoDayOrNull(input.firstDate);
  const monthStart = isoDayOrNull(input.monthStart);
  if (!priorDate || !firstDate || !monthStart) return null;
  if (input.hasMaterialTradesBetween) return null;
  if (firstDate < monthStart || firstDate <= priorDate) return null;
  const latest = addIsoUtcDays(monthStart, MONTH_WEALTH_COVERAGE_MAX_DAYS);
  if (firstDate > latest) return null;
  if (
    !Number.isFinite(input.priorAum) ||
    !Number.isFinite(input.firstAum) ||
    input.priorAum <= 0 ||
    input.firstAum <= 0
  ) {
    return null;
  }
  return { priorDate, firstDate };
}

export function detectMonthWealthCoverage(input: {
  priorDate: string;
  priorAum: number;
  firstDate: string;
  firstAum: number;
  monthStart: string;
  hasMaterialTradesBetween: boolean;
  netWorth: number;
  /** Holdings MTM already counted in Markets for the overnight window. */
  overnightHoldingsMtm?: number | null;
  priorCashAum?: number | null;
  firstCashAum?: number | null;
  priorInvestedAum?: number | null;
  firstInvestedAum?: number | null;
}): MonthWealthCoverage | null {
  const window = monthWealthCoverageWindow(input);
  if (!window) return null;
  const amount = money2(
    monthWealthCoverageLevelJump(input) -
      money2(input.overnightHoldingsMtm ?? 0),
  );
  const floor = monthWealthMaterialFloor(
    Math.max(input.netWorth, input.firstAum, input.priorAum),
  );
  if (Math.abs(amount) < floor) return null;
  return { amount, from: window.priorDate, to: window.firstDate };
}

/** Live calendar month is This; closed prior is Last. Do not swap. */
export function monthWealthPeriodPair(
  live: MonthWealthChange | null | undefined,
  prior: MonthWealthChange | null | undefined,
): {
  thisMonth: MonthWealthChange | null;
  lastMonth: MonthWealthChange | null;
} {
  return { thisMonth: live ?? null, lastMonth: prior ?? null };
}

export function monthWealthHasMaterialTradesBetween(
  trades: ReadonlyArray<{ date: string; type: string; amount: number }>,
  priorDate: string,
  firstDate: string,
): boolean {
  const prior = isoDayOrNull(priorDate);
  const first = isoDayOrNull(firstDate);
  if (!prior || !first) return false;
  return trades.some((row) => {
    const day = isoDayOrNull(row.date);
    if (!day || day <= prior || day > first) return false;
    if (row.type !== "buy" && row.type !== "sell") return false;
    return Math.abs(row.amount) >= MONTH_WEALTH_RESIDUAL_MIN_ABS;
  });
}

export function pickMonthWealthLotCitations(
  lots: readonly MonthWealthLotCitation[],
  limit = MONTH_WEALTH_LOT_CITATION_MAX,
): MonthWealthLotCitation[] {
  return [...lots]
    .map((row) => ({
      symbol: row.symbol.trim().toUpperCase(),
      date: isoDayOrNull(row.date) ?? "",
      amount: money2(row.amount),
      kind: row.kind,
    }))
    .filter(
      (row) =>
        row.symbol &&
        row.date &&
        Math.abs(row.amount) >= MONTH_WEALTH_RESIDUAL_MIN_ABS,
    )
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount))
    .slice(0, limit);
}

export function classifyMonthWealthResidual(
  residual: number,
  netWorth: number,
  split?: MonthWealthResidualSplit | null,
  lotNotional?: number | null,
): MonthWealthResidualKind {
  const floor = monthWealthMaterialFloor(netWorth);
  if (!Number.isFinite(residual) || Math.abs(residual) < floor) return "none";
  if (split) {
    const cashAbs = Math.abs(split.unexplainedCash);
    const investedAbs = Math.abs(split.unexplainedInvested);
    const residualAbs = Math.abs(residual);
    const dominates = (part: number) =>
      part >= floor && part >= residualAbs * 0.6;
    if (
      split.unexplainedInvested > 0 &&
      dominates(investedAbs) &&
      investedAbs >= cashAbs
    ) {
      return "new_lots";
    }
    if (
      split.unexplainedCash > 0 &&
      dominates(cashAbs) &&
      cashAbs > investedAbs
    ) {
      return "cash_in";
    }
    return "mixed";
  }
  const lots = lotNotional ?? 0;
  if (
    residual > 0 &&
    Number.isFinite(lots) &&
    lots >= floor &&
    lots >= Math.abs(residual) * 0.6
  ) {
    return "new_lots";
  }
  if (residual > 0) return "cash_in";
  return "mixed";
}

function pickInvestmentDrivers(
  positions: readonly MonthWealthPositionInput[],
  netWorth: number,
): string[] {
  const floor = Math.max(
    BRIDGE_DAY_DRIVER_MIN_ABS,
    Math.max(0, netWorth) * BRIDGE_DAY_DRIVER_MIN_AUM_SHARE,
  );
  const ranked = positions
    .map((position) => ({
      symbol: position.symbol.trim().toUpperCase(),
      pnl: estimatePositionMonthPnl(position),
    }))
    .filter((row) => row.symbol && Math.abs(row.pnl) >= floor)
    .sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));

  const merged = new Map<string, number>();
  for (const row of ranked) {
    merged.set(row.symbol, (merged.get(row.symbol) ?? 0) + row.pnl);
  }

  return [...merged.entries()]
    .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
    .slice(0, 2)
    .map(([symbol]) => symbol);
}

/**
 * Close the identity after rounding parts so UI euros always add up:
 * monthDelta = investment + income − expense + valuta + coverage + residual
 */
export function buildMonthWealthChange(
  input: MonthWealthBuildInput,
): MonthWealthChange {
  const fromLots = input.investmentPnl;
  const investmentPnl = money2(
    fromLots != null && Number.isFinite(fromLots)
      ? fromLots
      : input.positions.reduce(
          (sum, position) => sum + estimatePositionMonthPnl(position),
          0,
        ),
  );
  const investmentRealizedPnl = money2(input.investmentRealizedPnl ?? 0);
  const income = money2(input.income);
  const expense = money2(input.expense);
  const valuta = money2(input.valuta ?? 0);
  const valutaTrades = (input.valutaTrades ?? [])
    .map((row) => ({
      symbol: row.symbol.trim().toUpperCase(),
      date: row.date.trim().slice(0, 10),
    }))
    .filter((row) => row.symbol && /^\d{4}-\d{2}-\d{2}$/.test(row.date))
    .slice(0, 2);
  const coverage = money2(input.coverage ?? 0);
  const coverageFrom = isoDayOrNull(input.coverageFrom);
  const coverageTo = isoDayOrNull(input.coverageTo);
  const residualLots = pickMonthWealthLotCitations(input.residualLots ?? []);
  const snapshotStartDate = isoDayOrNull(input.snapshotStartDate);
  const snapshotEndDate = isoDayOrNull(input.snapshotEndDate);
  const snapshotStartAum =
    input.snapshotStartAum != null && Number.isFinite(input.snapshotStartAum)
      ? money2(input.snapshotStartAum)
      : null;
  const snapshotEndAum =
    input.snapshotEndAum != null && Number.isFinite(input.snapshotEndAum)
      ? money2(input.snapshotEndAum)
      : null;
  const netWorth = money2(input.netWorth);
  const monthDelta = money2(input.monthDelta);
  const residual = money2(
    monthDelta - (investmentPnl + income - expense + valuta + coverage),
  );
  const residualKind = classifyMonthWealthResidual(
    residual,
    netWorth,
    monthWealthResidualSplit({
      cashAum: input.cashAum,
      priorCashAum: input.priorCashAum,
      monthDelta,
      investmentPnl,
      income,
      expense,
      valuta,
      coverage,
    }),
    input.lotNotional,
  );
  const drivers =
    input.investmentDrivers && input.investmentDrivers.length > 0
      ? [...input.investmentDrivers]
      : pickInvestmentDrivers(input.positions, netWorth);

  return {
    year: input.year,
    month: input.month,
    netWorth,
    monthDelta,
    investmentPnl,
    investmentRealizedPnl,
    income,
    expense,
    valuta,
    valutaTrades,
    coverage,
    coverageFrom: coverage === 0 ? null : coverageFrom,
    coverageTo: coverage === 0 ? null : coverageTo,
    residual,
    residualKind,
    residualLots,
    snapshotStartDate,
    snapshotStartAum,
    snapshotEndDate,
    snapshotEndAum,
    investmentDrivers: drivers,
  };
}

export function monthWealthIdentityHolds(change: MonthWealthChange): boolean {
  const sum = money2(
    change.investmentPnl +
      change.income -
      change.expense +
      change.valuta +
      change.coverage +
      change.residual,
  );
  return sum === change.monthDelta;
}

/**
 * Morning sheet: mix bars next to Allokation are too loud for a glance.
 * Keep the helper + Explain. Flip on to restore the Übersicht card.
 */
export const BRIDGE_MONTH_WEALTH_CARD_ON_OVERVIEW = false;

export function shouldShowMonthWealthCard(
  change: MonthWealthChange | null | undefined,
): boolean {
  if (!change) return false;
  return (
    change.monthDelta !== 0 ||
    change.investmentPnl !== 0 ||
    change.income !== 0 ||
    change.expense !== 0 ||
    change.valuta !== 0 ||
    change.coverage !== 0
  );
}

/** @deprecated Use shouldShowMonthWealthCard. */
export const shouldShowMonthWealthFooter = shouldShowMonthWealthCard;

export type MonthWealthFooterLineId =
  | "delta"
  | "investment"
  | "cash"
  | "valuta"
  | "coverage"
  | "residual";

export type MonthWealthFooterLine = {
  id: MonthWealthFooterLineId;
  amount: number;
  residualKind?: Exclude<MonthWealthResidualKind, "none">;
};

export type MonthWealthWhyFocus =
  | "markets"
  | "cash"
  | "lots"
  | "income"
  | "spend"
  | "valuta"
  | "coverage"
  | "mixed";

/** A sleeve must cover this share of all abs parts to own the why line. */
export const MONTH_WEALTH_WHY_DOMINANCE = 0.6;

/** Dominant sleeve of the month identity — only when one part clearly leads. */
export function monthWealthWhyFocus(
  change: MonthWealthChange,
): MonthWealthWhyFocus {
  const residualAbs =
    change.residualKind === "none" ? 0 : Math.abs(change.residual);
  const valutaAbs = shouldShowMonthWealthValuta(change)
    ? Math.abs(change.valuta)
    : 0;
  const coverageAbs = shouldShowMonthWealthCoverage(change)
    ? Math.abs(change.coverage)
    : 0;
  const parts: Array<{ id: MonthWealthWhyFocus; abs: number }> = [
    { id: "markets", abs: Math.abs(change.investmentPnl) },
    { id: "income", abs: Math.abs(change.income) },
    { id: "spend", abs: Math.abs(change.expense) },
    { id: "valuta", abs: valutaAbs },
    { id: "coverage", abs: coverageAbs },
    {
      id:
        change.residualKind === "cash_in"
          ? "cash"
          : change.residualKind === "new_lots"
            ? "lots"
            : "mixed",
      abs: residualAbs,
    },
  ];
  const totalAbs = parts.reduce((sum, part) => sum + part.abs, 0);
  parts.sort((a, b) => b.abs - a.abs);
  const top = parts[0];
  if (!top || top.abs < MONTH_WEALTH_RESIDUAL_MIN_ABS) return "markets";
  if (totalAbs > 0 && top.abs / totalAbs >= MONTH_WEALTH_WHY_DOMINANCE) {
    return top.id;
  }
  return "mixed";
}

export function monthWealthFooterLines(
  change: MonthWealthChange,
): MonthWealthFooterLine[] {
  const lines: MonthWealthFooterLine[] = [
    { id: "delta", amount: change.monthDelta },
    { id: "investment", amount: change.investmentPnl },
    { id: "cash", amount: money2(change.income - change.expense) },
  ];
  if (shouldShowMonthWealthValuta(change)) {
    lines.push({ id: "valuta", amount: change.valuta });
  }
  if (shouldShowMonthWealthCoverage(change)) {
    lines.push({ id: "coverage", amount: change.coverage });
  }
  if (change.residualKind !== "none") {
    lines.push({
      id: "residual",
      amount: change.residual,
      residualKind: change.residualKind,
    });
  }
  return lines;
}

/** Drivers only — Δ is the sum. One driver is enough now that KPI tiles are gone. */
export const MONTH_WEALTH_WATERFALL_MIN_BARS = 1;
/** Floor so a leftover driver still draws a visible hair on the track. */
export const MONTH_WEALTH_MIX_MIN_WIDTH_PCT = 2;

export function monthWealthWaterfallLines(
  change: MonthWealthChange,
): MonthWealthFooterLine[] {
  const drivers = monthWealthFooterLines(change).filter(
    (line) => line.id !== "delta",
  );
  return drivers.length >= MONTH_WEALTH_WATERFALL_MIN_BARS ? drivers : [];
}

export function monthWealthWaterfallTone(
  amount: number,
): "gold" | "crimson" | "muted" {
  if (amount > 0) return "gold";
  if (amount < 0) return "crimson";
  return "muted";
}

export type MonthWealthMixRow = {
  id: MonthWealthFooterLineId;
  amount: number;
  residualKind?: Exclude<MonthWealthResidualKind, "none">;
  tone: "gold" | "crimson" | "muted";
  widthPct: number;
};

function roundMixPct(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Horizontal mix — bar length vs the largest |driver|, not equal columns. */
export function buildMonthWealthMixRows(
  lines: readonly MonthWealthFooterLine[],
): MonthWealthMixRow[] | null {
  if (lines.length < MONTH_WEALTH_WATERFALL_MIN_BARS) return null;

  let maxAbs = 0;
  for (const line of lines) {
    const abs = Math.abs(Number.isFinite(line.amount) ? line.amount : 0);
    if (abs > maxAbs) maxAbs = abs;
  }

  return lines.map((line) => {
    const amount = Number.isFinite(line.amount) ? line.amount : 0;
    const abs = Math.abs(amount);
    const raw = maxAbs > 0 ? (abs / maxAbs) * 100 : 0;
    const widthPct =
      abs === 0 ? 0 : Math.max(MONTH_WEALTH_MIX_MIN_WIDTH_PCT, raw);
    return {
      id: line.id,
      amount,
      residualKind: line.residualKind,
      tone: monthWealthWaterfallTone(amount),
      widthPct: roundMixPct(widthPct),
    };
  });
}

/** Where the captain should open this sleeve of the month Δ. */
export function monthWealthLookHref(
  line: MonthWealthFooterLine,
  change: MonthWealthChange,
): string {
  if (line.id === "cash") {
    return `/budget/spend?year=${change.year}&month=${change.month}`;
  }
  if (line.id === "valuta") {
    return "/logbook";
  }
  if (line.id === "coverage") {
    return "/fleet";
  }
  if (line.id === "residual" && line.residualKind === "cash_in") {
    return "/fleet?view=cash";
  }
  if (line.id === "residual" && line.residualKind === "new_lots") {
    return "/logbook";
  }
  return "/fleet";
}
