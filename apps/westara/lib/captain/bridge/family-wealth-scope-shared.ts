import { dayChangePctFromPriorAum } from "@/lib/captain/bridge/bridge-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";

export type FamilyWealthTrendDirection = "up" | "down" | "flat";

export type BridgeNetWorthTrend = {
  /** Flow-adjusted market AUM — window % and direction (I5, no illiquid). */
  trendValues: number[];
  /**
   * Raw marked AUM plus current included illiquid nets — plot + hover.
   * Last point is live total wealth when the tape was overlaid.
   */
  trendLevels?: number[];
  /** YYYY-MM-DD, same length as `trendValues` when the tape carried dates. */
  trendDates: string[];
  /**
   * Window return. `sliceBridgeNetWorthTrend` uses plotted levels so the chip
   * matches callout euros. Full-tape builders may still pass flow-adjusted %.
   */
  trendPct: number | null;
  trendDirection: FamilyWealthTrendDirection;
};

export type AumTapePoint = {
  totalAum: number;
  cashAum?: number | null;
  investedAum?: number | null;
  /** Strategy-sleeve Fonds total baked into `totalAum` when stored (null on legacy rows). */
  statementAum?: number | null;
  /**
   * Book cost the night the snapshot was written. The chart uses it to
   * reject an unmarked or missing book. It is not a second wealth line.
   */
  totalCost?: number | null;
  /**
   * Cash walk before the first split snapshot. Not a marked book.
   * Unified and portfolio lines omit these days.
   */
  cashHistory?: boolean;
  /** Snapshot day (YYYY-MM-DD) when the tape came from AUM series. */
  date?: string;
};

/**
 * Which book the Übersicht line draws.
 * Household is the cash sleeve. Portfolio is equities plus BTC.
 * Unified is the full marked book, plus illiquid on the plot only.
 */
export type BridgeNetWorthScope = "unified" | "household" | "portfolio";

export function bridgeNetWorthScopeForFocus(
  focus: CaptainFocus,
): BridgeNetWorthScope {
  if (focus === "household") return "household";
  if (focus === "portfolio") return "portfolio";
  return "unified";
}

/**
 * Gold headline for the scoped book. Illiquid stays on unified only.
 * `loanObligation` is signed Restschuld outside a contributing Sachwert.
 * Alles and Haushalt include it. Vermögen does not.
 */
export function bridgeScopedWealthTotal(input: {
  scope: BridgeNetWorthScope;
  totalWealth: number;
  cashAum: number;
  investedAum: number;
  loanObligation?: number;
}): number {
  const loans =
    input.scope === "portfolio" ? 0 : finiteWealth(input.loanObligation ?? 0);
  if (input.scope === "household") return finiteWealth(input.cashAum) + loans;
  if (input.scope === "portfolio") return finiteWealth(input.investedAum);
  return finiteWealth(input.totalWealth) + loans;
}

/** Constant illiquid lift. Scoped books stay on the market sleeve. */
export function bridgeNetWorthIlliquidOffset(
  scope: BridgeNetWorthScope,
  illiquidNet: number | undefined,
): number {
  if (scope !== "unified") return 0;
  return finiteWealth(illiquidNet ?? 0);
}

function finiteWealth(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

function sleeveAum(
  point: AumTapePoint,
  scope: Exclude<BridgeNetWorthScope, "unified">,
): number | null {
  const value = scope === "household" ? point.cashAum : point.investedAum;
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  if (scope === "household") return value;
  // Anlagen is invested holdings plus Strategien, like its hero (2026-12-21).
  const strategies = point.statementAum;
  if (typeof strategies !== "number" || !Number.isFinite(strategies)) {
    return value;
  }
  return value + strategies;
}

/**
 * Keep the sleeve the focus asked for, including a flat or negative book.
 * Legacy rows with no cash/invested split are dropped — they must not be
 * drawn as if they were only household or only portfolio.
 */
export function scopeBridgeAumTape(
  points: readonly AumTapePoint[],
  scope: BridgeNetWorthScope,
): AumTapePoint[] {
  if (scope === "unified") {
    return points.filter((point) => !point.cashHistory);
  }
  const scoped: AumTapePoint[] = [];
  for (const point of points) {
    const sleeve = sleeveAum(point, scope);
    if (sleeve == null) continue;
    scoped.push({
      date: point.date,
      totalAum: sleeve,
      cashAum: scope === "household" ? sleeve : 0,
      investedAum: scope === "portfolio" ? sleeve : 0,
    });
  }
  return scoped;
}

export type BridgeLiveAumTapeSplit = {
  cashAum: number;
  /** Invested holdings, report funds included. Same as the stored nights. */
  investedAum: number;
  /**
   * Strategien Endwert. Stored nights keep it apart from `investedAum`;
   * Anlagen draws both (2026-12-21). Absent is zero.
   */
  statementAum?: number;
  /**
   * Today's unified book before illiquid nets and loans: quoted market AUM
   * (cash, Bitcoin BTC, Bitcoin XBT, listed) plus statement funds and
   * receivables. Pins today's unified point so the line ends on the hero.
   * Omitted: cash + invested.
   */
  bookAum?: number;
};

/** Live cash + invested, including a flat or negative book. Non-finite is 0. */
export function bridgeLiveMarketAum(live: BridgeLiveAumTapeSplit): number {
  const total = live.cashAum + live.investedAum;
  return Number.isFinite(total) ? total : 0;
}

/** Today's unified tape total: the hero book when known, else cash + invested. */
export function bridgeLiveBookAum(live: BridgeLiveAumTapeSplit): number {
  if (typeof live.bookAum === "number" && Number.isFinite(live.bookAum)) {
    return live.bookAum;
  }
  return bridgeLiveMarketAum(live);
}

/** Treasury sleeves the hero and the chart both read. */
export type BridgeHeroTreasury = {
  cashValue: number;
  btcValue: number;
  xbtValue: number;
  equitiesValue: number;
  /** Report funds. Outside the quoted book, inside Anlagen. Absent is zero. */
  statementFundValue?: number;
  /** Strategien. Outside the quoted book, inside Anlagen. Absent is zero. */
  statementSleeveValue?: number;
};

/**
 * Invested holdings: Bitcoin BTC + Bitcoin XBT + listed equities/ETFs +
 * report funds. Same book as a stored night's `investedAum` (market − cash)
 * and the Konten ring. Anlagen Positionen divide by this.
 */
export function bridgeInvestedHoldingsAum(
  treasury: BridgeHeroTreasury,
): number {
  return finiteWealth(
    treasury.btcValue +
      treasury.xbtValue +
      treasury.equitiesValue +
      finiteWealth(treasury.statementFundValue ?? 0),
  );
}

/**
 * Anlagen gold: invested holdings plus Strategien. Report funds and
 * Strategien used to fall out here while Alles counted them (2026-12-21).
 */
export function bridgeInvestedAum(treasury: BridgeHeroTreasury): number {
  return finiteWealth(
    bridgeInvestedHoldingsAum(treasury) +
      finiteWealth(treasury.statementSleeveValue ?? 0),
  );
}

/**
 * Live split for today's chart point, from the same book as the hero.
 * `totalWealth` is marketAum + illiquidNet + receivableNet + statementNet.
 * The chart adds illiquid (and loans) back as offsets, so `bookAum` drops
 * illiquid here. Invested and Strategien match the stored nights, so the
 * Anlagen line does not step on today. Plotted end = hero for every scope.
 */
export function bridgeLiveAumSplitFromBook(book: {
  totalWealth: number;
  illiquidNet: number;
  treasury: BridgeHeroTreasury;
}): Required<BridgeLiveAumTapeSplit> {
  return {
    cashAum: finiteWealth(book.treasury.cashValue),
    investedAum: bridgeInvestedHoldingsAum(book.treasury),
    statementAum: finiteWealth(book.treasury.statementSleeveValue ?? 0),
    bookAum: finiteWealth(book.totalWealth) - finiteWealth(book.illiquidNet),
  };
}

/**
 * Heute % against the hero total. The euro stays the quoted
 * tradable P&L; only the denominator is the gold book. When the gold book
 * is not positive (loans above assets) a % of it means nothing, so the
 * quoted-book % is kept. Null without a quote.
 */
export function bridgeHeroDayChangePct(
  day: {
    dayChange: number | null | undefined;
    dayChangePct?: number | null | undefined;
  },
  heroTotal: number,
): number | null {
  const { dayChange, dayChangePct: quotedPct } = day;
  if (typeof dayChange !== "number" || !Number.isFinite(dayChange)) {
    return null;
  }
  if (
    Number.isFinite(heroTotal) &&
    heroTotal > 0 &&
    heroTotal - dayChange > 0
  ) {
    return dayChangePctFromPriorAum(dayChange, heroTotal);
  }
  return typeof quotedPct === "number" && Number.isFinite(quotedPct)
    ? quotedPct
    : null;
}
