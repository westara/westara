/** Client-safe bridge types — no database imports. */

import {
  BRIDGE_ALLOCATION_MIN_SLICE_PCT,
  foldAllocationSlicesBelowPct,
  formatHoldingShortDisplayName,
} from "@/lib/captain/bridge/bridge-allocation-class-shared";
import {
  priceChangePctOverDays,
  usdTapeClose,
} from "@/lib/captain/bridge/bridge-allocation-insight-shared";
import type { TreasuryBreakdown } from "@/lib/captain/bridge/treasury-shared";
import {
  isBtcSymbol,
  resolveCashCurrencyCode,
} from "@/lib/captain/bridge/treasury-shared";
import type { FleetViewMode } from "@/lib/captain/fleet/fleet-shared";
import {
  historicalFxKey,
  normalizeCurrencyCode,
} from "@/lib/captain/fx/fx-shared";
import { isHoldingCashBucket } from "@/lib/captain/holdings/holding-bucket-shared";
import { isXbtForkSymbol } from "@/lib/captain/pricing/xbt-live-shared";

/** Quiet names under Tag — not a movers strip. */
export const BRIDGE_DAY_DRIVERS_LIMIT = 3;

export type BridgeDayDriverItem = {
  symbol: string;
  /** `/fleet?highlight=` — opens the Holdings position sheet. */
  href: string;
};

/**
 * Names that drove today's portfolio move (by € contribution).
 * Shown under day change when the day is material — not a separate movers strip.
 */
export type BridgeDayDrivers = {
  /** 1–3 symbols that share Tag's sign, largest |€ impact| first. */
  symbols: string[];
  items: BridgeDayDriverItem[];
  /** First driver sheet link (older readers / group fallback). */
  href: string;
};

/** KPI strip payload for Bridge (live + marketing demos). */
export type BridgeKpiData = {
  baseCurrency?: string;
  totalAum: number;
  /** A home, holding, or standalone loan was left out because the FX rate is missing. */
  fxRateMissing?: boolean;
  /** How many of those items were left out. The hero uses this on one short line. */
  fxMissingCount?: number;
  /** Market AUM for Explain — movers must not cite total wealth (I5). */
  marketAum?: number;
  /** Quote day P&L. Null when there is no tradable mark — omit Tag, do not print 0. */
  dayChange: number | null;
  dayChangePct: number | null;
  btcWeightPct: number;
  /** @deprecated Momentum lives on Radar — optional for older marketing demos. */
  momentumAvg?: number | null;
  positionCount: number;
  /** Included illiquid nets in the gold total. 0 when none contribute. */
  illiquidNet?: number;
  treasury?: TreasuryBreakdown;
  /** 30-day sleeve EUR whispers; null sleeve = hide spark. */
  treasurySparks?: {
    equities: number[] | null;
    cash: number[] | null;
    btc: number[] | null;
  };
  /** Quiet day-change enrichment — omit when flat / below noise. */
  dayDrivers?: BridgeDayDrivers | null;
  /** Open-book unrealized vs cost (null when cost basis unknown). */
  openPnl?: number | null;
  openPnlPct?: number | null;
  /**
   * Realized report net P&L (logbook sells) — same engine as /reports/realized.
   * Primary = YTD; footer = all-time depot. Null only when load fails.
   */
  realizedYtdPnl?: number | null;
  realizedYtdPct?: number | null;
  realizedYtdYear?: number | null;
  realizedAllTimePnl?: number | null;
  realizedAllTimePct?: number | null;
  realizedSellCount?: number | null;
};

export type BridgeCashHolding = {
  symbol: string;
  assetClass: string;
  /** Host account type — credit_card is never cash. */
  accountType?: string | null;
};

/** Cash treasury rows (EUR, USD, …) do not belong in movers or momentum heatmaps. */
export function isBridgeCashHolding(row: BridgeCashHolding): boolean {
  return isHoldingCashBucket(row);
}

export type BridgeAllocationSlice = {
  key: string;
  label: string;
  value: number;
  pct: number;
  fill: string;
};

/**
 * Max named holdings in Bridge allocation Holdings mode before “Other”.
 * Nine keeps the donut readable (Top N + Other). Two more than the old
 * seven, and no further — a tenth named row starts to compete with Other.
 * Slices under BRIDGE_ALLOCATION_MIN_SLICE_PCT also fold into Other.
 */
export const BRIDGE_ALLOCATION_HOLDINGS_LIMIT = 9;

export type BridgeAllocationHoldingSource = {
  id: string;
  accountId: string;
  symbol: string;
  name: string | null;
  assetClass: string;
  /** Host account type — credit_card excluded from cash slices. */
  accountType?: string | null;
  marketValue: number;
  /** Native cash currency — used to split multi-fiat cash in Holdings mode. */
  currency?: string | null;
  /** Daily closes from Fleet — drives the quiet 30d row delta when long enough. */
  sparklineCloses?: readonly number[];
  /** ISO bar dates aligned with `sparklineCloses`; no dates → no delta. */
  sparklineDates?: readonly string[];
  /**
   * Currency of the price tape (not the book currency). Null when unknown.
   * With a display currency set, an unknown tape hides the 30 T delta.
   */
  quoteCurrency?: string | null;
};

export type BridgeAllocationHoldingsOptions = {
  limit?: number;
  minPct?: number;
  /** When set, 30 T is priced in this currency. Omitted → raw tape percent. */
  displayCurrency?: string | null;
  /** `historicalFxKey(quote, display, date)` → display units per 1 quote. */
  fxToDisplay?: ReadonlyMap<string, number>;
};

/**
 * Single holding (or cash/BTC rollup / Other) for Bridge allocation Holdings mode.
 * Pure client-safe — deep-links into Fleet.
 */
export type BridgeAllocationHoldingRow = {
  key: string;
  /** Display ticker or “Cash” / “Other”. */
  symbol: string;
  /** Instrument long name from Fleet — legend only; cash / BTC / Other omit. */
  name: string | null;
  value: number;
  pct: number;
  href: string | null;
  kind: "holding" | "cash" | "btc" | "xbt" | "other";
  /** How many positions folded into Other (kind === "other"). */
  otherCount?: number;
  /**
   * Quiet 7-calendar-day price change (%), instrument performance only.
   */
  change7dPct?: number | null;
  /**
   * Quiet 30-calendar-day price change (%), instrument performance only,
   * in the display currency when one was passed. Null when no dated
   * sparkline, the tape is gappy, cash / Other, or historical FX is missing.
   */
  change30dPct?: number | null;
  /**
   * Quiet 90-calendar-day price change (%), instrument performance only.
   */
  change90dPct?: number | null;
};

function allocationChangeOverDaysPct(
  row: {
    kind: "holding" | "cash" | "btc" | "xbt";
    quoteCurrency?: string | null;
    sparklineCloses?: readonly number[];
    sparklineDates?: readonly string[];
  },
  days: number,
  options?: BridgeAllocationHoldingsOptions,
): number | null {
  if (row.kind !== "holding" && row.kind !== "btc" && row.kind !== "xbt") {
    return null;
  }
  const closes = row.sparklineCloses ?? [];
  const dates = row.sparklineDates;
  const display = normalizeCurrencyCode(options?.displayCurrency ?? "");
  if (!display) return priceChangePctOverDays(closes, dates, { days });
  const quote = normalizeCurrencyCode(row.quoteCurrency ?? "");
  if (!quote) return null;
  const rates = options?.fxToDisplay;
  const eurPerUsd = (date: string): number | null => {
    const rate = rates?.get(historicalFxKey("USD", "EUR", date));
    if (rate == null || !Number.isFinite(rate) || !(rate > 0)) return null;
    return rate;
  };
  const dollarListing = (close: number, date: string): number => {
    if (quote !== "USD") return close;
    const eur = eurPerUsd(date);
    return eur == null ? close : usdTapeClose(close, eur);
  };
  if (quote === display) {
    if (quote !== "USD") return priceChangePctOverDays(closes, dates, { days });
    return priceChangePctOverDays(closes, dates, {
      days,
      toDisplay: (close, date) => dollarListing(close, date),
    });
  }
  return priceChangePctOverDays(closes, dates, {
    days,
    toDisplay: (close, date) => {
      const rate = rates?.get(historicalFxKey(quote, display, date));
      if (rate == null || !Number.isFinite(rate) || !(rate > 0)) return null;
      return dollarListing(close, date) * rate;
    },
  });
}

/**
 * Rank holdings by weight; merge multi-account same ticker; roll cash + BTC
 * (netting overdrafts into the same fiat slice); cap at `limit` named rows +
 * fold slices under `minPct` into Other. Net-negative buckets are omitted.
 */
export function buildBridgeAllocationHoldings(
  rows: BridgeAllocationHoldingSource[],
  totalAum: number,
  options?: BridgeAllocationHoldingsOptions,
): BridgeAllocationHoldingRow[] {
  const limit = options?.limit ?? BRIDGE_ALLOCATION_HOLDINGS_LIMIT;
  const minPct = options?.minPct ?? BRIDGE_ALLOCATION_MIN_SLICE_PCT;
  if (!Number.isFinite(totalAum) || totalAum <= 0 || limit <= 0) return [];

  type Acc = {
    key: string;
    symbol: string;
    name: string | null;
    value: number;
    kind: "holding" | "cash" | "btc" | "xbt";
    accountId?: string;
    primaryValue: number;
    sparklineCloses?: readonly number[];
    sparklineDates?: readonly string[];
    quoteCurrency?: string | null;
  };

  const byKey = new Map<string, Acc>();

  for (const row of rows) {
    // Net overdrafts into the same cash/ticker bucket (Categories already does).
    if (!Number.isFinite(row.marketValue) || row.marketValue === 0) continue;

    if (isBridgeCashHolding(row)) {
      // Per-fiat cash slices (EUR / USD / …) match Categories mode.
      const code = resolveCashCurrencyCode({
        symbol: row.symbol,
        currency: row.currency,
      });
      const key = code ? `cash:${code}` : "cash";
      const symbol = code ?? "Cash";
      const existing = byKey.get(key);
      if (existing) {
        existing.value += row.marketValue;
        if (row.marketValue > existing.primaryValue) {
          existing.primaryValue = row.marketValue;
        }
      } else {
        byKey.set(key, {
          key,
          symbol,
          name: null,
          value: row.marketValue,
          kind: "cash",
          primaryValue: row.marketValue,
        });
      }
      continue;
    }

    if (isBtcSymbol(row.symbol)) {
      const existing = byKey.get("btc");
      if (existing) {
        existing.value += row.marketValue;
        if (row.marketValue > existing.primaryValue) {
          existing.primaryValue = row.marketValue;
          existing.sparklineCloses = row.sparklineCloses;
          existing.sparklineDates = row.sparklineDates;
          existing.quoteCurrency = row.quoteCurrency;
        }
      } else {
        byKey.set("btc", {
          key: "btc",
          symbol: "BTC",
          name: null,
          value: row.marketValue,
          kind: "btc",
          primaryValue: row.marketValue,
          sparklineCloses: row.sparklineCloses,
          sparklineDates: row.sparklineDates,
          quoteCurrency: row.quoteCurrency,
        });
      }
      continue;
    }

    if (isXbtForkSymbol(row.symbol)) {
      const existing = byKey.get("xbt");
      if (existing) {
        existing.value += row.marketValue;
        if (row.marketValue > existing.primaryValue) {
          existing.primaryValue = row.marketValue;
          existing.sparklineCloses = row.sparklineCloses;
          existing.sparklineDates = row.sparklineDates;
          existing.quoteCurrency = row.quoteCurrency;
        }
      } else {
        byKey.set("xbt", {
          key: "xbt",
          symbol: "Bitcoin XBT",
          name: null,
          value: row.marketValue,
          kind: "xbt",
          primaryValue: row.marketValue,
          sparklineCloses: row.sparklineCloses,
          sparklineDates: row.sparklineDates,
          quoteCurrency: row.quoteCurrency,
        });
      }
      continue;
    }

    const symbol = row.symbol.trim();
    if (!symbol) continue;
    const key = `eq:${symbol.toUpperCase()}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.value += row.marketValue;
      if (row.marketValue > existing.primaryValue) {
        existing.primaryValue = row.marketValue;
        existing.accountId = row.accountId;
        existing.symbol = symbol;
        existing.name = row.name?.trim() || existing.name;
        existing.sparklineCloses = row.sparklineCloses;
        existing.sparklineDates = row.sparklineDates;
        existing.quoteCurrency = row.quoteCurrency;
      }
    } else {
      byKey.set(key, {
        key,
        symbol,
        name: row.name?.trim() || null,
        value: row.marketValue,
        kind: "holding",
        accountId: row.accountId,
        primaryValue: row.marketValue,
        sparklineCloses: row.sparklineCloses,
        sparklineDates: row.sparklineDates,
        quoteCurrency: row.quoteCurrency,
      });
    }
  }

  const ranked = [...byKey.values()]
    .filter((row) => row.value > 0)
    .sort((a, b) => b.value - a.value);
  if (!ranked.length) return [];

  const named = ranked.slice(0, limit);
  const rest = ranked.slice(limit);

  const result: BridgeAllocationHoldingRow[] = named.map((row) => {
    let href: string | null = null;
    if (row.kind === "cash") href = "/fleet?view=cash";
    else if (row.kind === "btc") href = "/fleet?view=btc";
    else if (row.kind === "xbt") href = "/fleet?view=xbt";
    else {
      const params = new URLSearchParams({ highlight: row.symbol });
      if (row.accountId) params.set("accountId", row.accountId);
      href = `/fleet?${params.toString()}`;
    }
    const shortName =
      row.kind === "holding"
        ? formatHoldingShortDisplayName(row.name)
        : row.kind === "btc"
          ? "Bitcoin BTC"
          : row.kind === "xbt"
            ? "Bitcoin XBT"
            : null;
    const change7dPct = allocationChangeOverDaysPct(row, 7, options);
    const change30dPct = allocationChangeOverDaysPct(row, 30, options);
    const change90dPct = allocationChangeOverDaysPct(row, 90, options);
    return {
      key: row.key,
      symbol: row.symbol,
      name: shortName,
      value: row.value,
      pct: (row.value / totalAum) * 100,
      href,
      kind: row.kind,
      change7dPct,
      change30dPct,
      change90dPct,
    };
  });

  if (rest.length > 0) {
    const otherValue = rest.reduce((sum, r) => sum + r.value, 0);
    result.push({
      key: "other",
      symbol: "Other",
      name: null,
      value: otherValue,
      pct: (otherValue / totalAum) * 100,
      href: "/fleet",
      kind: "other",
      otherCount: rest.length,
    });
  }

  return foldAllocationSlicesBelowPct(result, totalAum, {
    minPct,
    createOther: (folded) => ({
      key: "other",
      symbol: "Other",
      name: null,
      value: folded.value,
      pct: folded.pct,
      href: "/fleet",
      kind: "other" as const,
      otherCount: folded.otherCount,
    }),
    mergeOther: (existing, folded) => ({
      ...existing,
      value: folded.value,
      pct: folded.pct,
      otherCount: folded.otherCount,
    }),
  });
}

export type BridgeAllocationViewMode = "categories" | "holdings";

export const BRIDGE_ALLOCATION_VIEW_STORAGE_KEY =
  "captain.bridge.allocation.view";

export function parseBridgeAllocationViewMode(
  value: string | null | undefined,
): BridgeAllocationViewMode | null {
  if (value === "categories" || value === "holdings") return value;
  return null;
}

export const BRIDGE_ALLOCATION_VIEW_DEFAULT: BridgeAllocationViewMode =
  "categories";

const BRIDGE_ALLOCATION_VIEW_CHANGE_EVENT =
  "captain-bridge-allocation-view-change";

export function readBridgeAllocationViewMode(): BridgeAllocationViewMode {
  if (typeof window === "undefined") return BRIDGE_ALLOCATION_VIEW_DEFAULT;
  try {
    return (
      parseBridgeAllocationViewMode(
        window.localStorage.getItem(BRIDGE_ALLOCATION_VIEW_STORAGE_KEY),
      ) ?? BRIDGE_ALLOCATION_VIEW_DEFAULT
    );
  } catch {
    return BRIDGE_ALLOCATION_VIEW_DEFAULT;
  }
}

/** useSyncExternalStore subscribe — same-tab write + cross-tab storage. */
export function subscribeBridgeAllocationViewMode(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_ALLOCATION_VIEW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_ALLOCATION_VIEW_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeAllocationViewMode(
  mode: BridgeAllocationViewMode,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIDGE_ALLOCATION_VIEW_STORAGE_KEY, mode);
    window.dispatchEvent(new Event(BRIDGE_ALLOCATION_VIEW_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}

export type BridgeAllocationDeltaWindow = "7d" | "30d" | "90d";

export const BRIDGE_ALLOCATION_DELTA_WINDOW_ORDER: readonly BridgeAllocationDeltaWindow[] =
  ["7d", "30d", "90d"];

export const BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT: BridgeAllocationDeltaWindow =
  "30d";

export const BRIDGE_ALLOCATION_DELTA_WINDOW_STORAGE_KEY =
  "captain.bridge.allocation.deltaWindow";

const BRIDGE_ALLOCATION_DELTA_WINDOW_CHANGE_EVENT =
  "captain-bridge-allocation-delta-window-change";

export function parseBridgeAllocationDeltaWindow(
  value: string | null | undefined,
): BridgeAllocationDeltaWindow | null {
  if (value === "7d" || value === "30d" || value === "90d") return value;
  return null;
}

export function nextBridgeAllocationDeltaWindow(
  current: BridgeAllocationDeltaWindow,
): BridgeAllocationDeltaWindow {
  const index = BRIDGE_ALLOCATION_DELTA_WINDOW_ORDER.indexOf(current);
  return (
    BRIDGE_ALLOCATION_DELTA_WINDOW_ORDER[
      (index + 1) % BRIDGE_ALLOCATION_DELTA_WINDOW_ORDER.length
    ] ?? BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT
  );
}

export function readBridgeAllocationDeltaWindow(): BridgeAllocationDeltaWindow {
  if (typeof window === "undefined") {
    return BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT;
  }
  try {
    return (
      parseBridgeAllocationDeltaWindow(
        window.localStorage.getItem(BRIDGE_ALLOCATION_DELTA_WINDOW_STORAGE_KEY),
      ) ?? BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT
    );
  } catch {
    return BRIDGE_ALLOCATION_DELTA_WINDOW_DEFAULT;
  }
}

export function subscribeBridgeAllocationDeltaWindow(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_ALLOCATION_DELTA_WINDOW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(
      BRIDGE_ALLOCATION_DELTA_WINDOW_CHANGE_EVENT,
      handler,
    );
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeAllocationDeltaWindow(
  next: BridgeAllocationDeltaWindow,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      BRIDGE_ALLOCATION_DELTA_WINDOW_STORAGE_KEY,
      next,
    );
    window.dispatchEvent(
      new Event(BRIDGE_ALLOCATION_DELTA_WINDOW_CHANGE_EVENT),
    );
  } catch {
    /* private mode / quota */
  }
}

export type BridgeHeatmapCell = {
  id: string;
  accountId: string;
  symbol: string;
  score: number;
  marketValue: number;
  weightPct: number;
};

export type BridgeMover = {
  id: string;
  accountId?: string;
  symbol: string;
  name: string | null;
  changePct: number;
  momentumScore: number | null;
  marketValue: number;
  /** Rolled-up treasury rows link to segmented Fleet views. */
  fleetView?: Extract<FleetViewMode, "cash" | "btc">;
};

export type BridgeMoverSourceRow = {
  id: string;
  accountId: string;
  symbol: string;
  name: string | null;
  assetClass: string;
  changePct: number;
  momentumScore: number | null;
  marketValue: number;
};

function weightedMomentumScore(rows: BridgeMoverSourceRow[]): number | null {
  let weighted = 0;
  let totalValue = 0;
  for (const row of rows) {
    if (row.momentumScore == null || row.marketValue <= 0) continue;
    weighted += row.momentumScore * row.marketValue;
    totalValue += row.marketValue;
  }
  if (totalValue <= 0) return null;
  return weighted / totalValue;
}

function combineTreasuryMovers(
  rows: BridgeMoverSourceRow[],
  rollup: {
    id: string;
    symbol: string;
    name: string;
    fleetView: Extract<FleetViewMode, "cash" | "btc">;
    changePct?: number;
  },
): BridgeMover {
  const marketValue = rows.reduce((sum, row) => sum + row.marketValue, 0);
  const changePct =
    rollup.changePct ??
    rows.find((row) => row.changePct !== 0)?.changePct ??
    rows[0]?.changePct ??
    0;

  return {
    id: rollup.id,
    symbol: rollup.symbol,
    name: rollup.name,
    changePct,
    momentumScore:
      rollup.fleetView === "btc" ? weightedMomentumScore(rows) : null,
    marketValue,
    fleetView: rollup.fleetView,
  };
}

/**
 * Tradable Bridge movers: cash excluded, BTC rolled up, equities kept as rows.
 * No ranking/limit — callers sort for movers vs day-drivers.
 */
export function buildBridgeTradableMovers(
  rows: BridgeMoverSourceRow[],
): BridgeMover[] {
  const btcRows: BridgeMoverSourceRow[] = [];
  const equityRows: BridgeMoverSourceRow[] = [];

  for (const row of rows) {
    if (row.marketValue <= 0) continue;
    if (!Number.isFinite(row.changePct)) continue;
    if (isBridgeCashHolding(row)) continue;
    if (isBtcSymbol(row.symbol)) btcRows.push(row);
    else equityRows.push(row);
  }

  const treasury: BridgeMover[] = [];
  if (btcRows.length > 0) {
    treasury.push(
      combineTreasuryMovers(btcRows, {
        id: "rollup:btc",
        symbol: "BTC",
        name: "Bitcoin",
        fleetView: "btc",
      }),
    );
  }

  const equityMovers: BridgeMover[] = equityRows.map((row) => ({
    id: row.id,
    accountId: row.accountId,
    symbol: row.symbol,
    name: row.name,
    changePct: row.changePct,
    momentumScore: row.momentumScore,
    marketValue: row.marketValue,
  }));

  return [...treasury, ...equityMovers];
}

/** Roll BTC into one treasury row; fill remaining slots with equity movers by |day %|. Cash is excluded. */
export function buildBridgeTopMovers(
  rows: BridgeMoverSourceRow[],
  options?: { limit?: number },
): BridgeMover[] {
  const limit = options?.limit ?? 8;
  const all = buildBridgeTradableMovers(rows);
  if (limit <= 0) return [];

  const treasury = all.filter((m) => m.fleetView === "btc");
  const equitySlots = Math.max(0, limit - treasury.length);
  const equityMovers = all
    .filter((m) => m.fleetView !== "btc")
    .sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct))
    .slice(0, equitySlots);

  return [...treasury, ...equityMovers];
}

export function buildBridgeMoverHref(mover: BridgeMover): string {
  if (mover.fleetView) return `/fleet?view=${mover.fleetView}`;
  const params = new URLSearchParams({ highlight: mover.symbol.trim() });
  if (mover.accountId) params.set("accountId", mover.accountId);
  return `/fleet?${params.toString()}`;
}

/** Day-driver tickers always open the Holdings detail sheet (incl. BTC). */
export function buildBridgeDayDriverHref(
  mover: Pick<BridgeMover, "symbol" | "accountId">,
): string {
  const params = new URLSearchParams({
    highlight: mover.symbol.trim().toUpperCase(),
  });
  if (mover.accountId) params.set("accountId", mover.accountId);
  return `/fleet?${params.toString()}`;
}

export function resolveBridgeDayDriverItems(
  drivers: BridgeDayDrivers,
): BridgeDayDriverItem[] {
  if (drivers.items && drivers.items.length > 0) return drivers.items;
  return drivers.symbols.map((symbol) => ({
    symbol,
    href: buildBridgeDayDriverHref({ symbol }),
  }));
}

/**
 * Approx. base-currency day P&L from a mark that is *already* after the move.
 * If changePct is the day return r (as %), then:
 *   prev = MV / (1 + r/100),  Δ = prev × r/100 = MV × r / (100 + r)
 * Guard: r ≤ −100% (wipeout) → treat contribution as −MV (finite floor).
 */
export function estimateMoverContribution(
  mover: Pick<BridgeMover, "marketValue" | "changePct">,
): number {
  const { marketValue, changePct } = mover;
  if (
    !Number.isFinite(marketValue) ||
    !Number.isFinite(changePct) ||
    marketValue <= 0 ||
    changePct === 0
  ) {
    return 0;
  }
  // Denominator 100 + changePct = 100×(1+r); zero when r = −100%.
  const denom = 100 + changePct;
  if (denom <= 0) return -marketValue;
  return (marketValue * changePct) / denom;
}

/** Sum mark-to-market day P&L across tradable movers (cash excluded by caller). */
export function sumMoverDayChange(
  movers: readonly Pick<BridgeMover, "marketValue" | "changePct">[],
): number {
  return movers.reduce(
    (sum, mover) => sum + estimateMoverContribution(mover),
    0,
  );
}

/**
 * Day % vs the book *before* today's marks. `totalAum` is already after the move.
 * Using current AUM as the denominator shrinks up-days and inflates down-days.
 */
export function dayChangePctFromPriorAum(
  dayChange: number,
  totalAum: number,
): number {
  if (
    !Number.isFinite(dayChange) ||
    !Number.isFinite(totalAum) ||
    totalAum <= 0
  ) {
    return 0;
  }
  const priorAum = totalAum - dayChange;
  if (priorAum <= 0) return 0;
  return (dayChange / priorAum) * 100;
}

/**
 * Bridge / bar TAG is quote day P&L — never AUM-vs-yesterday.
 * Snapshot AUM deltas include cash AIS, new lots, and duplicate holdings.
 */
export function resolveBridgeDayChange(input: {
  movers: readonly Pick<BridgeMover, "marketValue" | "changePct">[];
  totalAum: number;
}): { dayChange: number; dayChangePct: number } {
  const dayChange = sumMoverDayChange(input.movers);
  return {
    dayChange,
    dayChangePct: dayChangePctFromPriorAum(dayChange, input.totalAum),
  };
}

/** Quoted Tag pair, or null when either side is missing (including cash-only). */
export function quotedBridgeDayChange(
  dayChange: number | null | undefined,
  dayChangePct: number | null | undefined,
): { dayChange: number; dayChangePct: number } | null {
  if (
    typeof dayChange !== "number" ||
    typeof dayChangePct !== "number" ||
    !Number.isFinite(dayChange) ||
    !Number.isFinite(dayChangePct)
  ) {
    return null;
  }
  return { dayChange, dayChangePct };
}

/**
 * Quote day P&L, or null when there is no tradable mark.
 * Cash-only / missing quotes must omit Tag — not a fake flat day.
 * Flat quoted names still resolve to 0 / 0%.
 */
export function resolveQuotedBridgeDayChange(input: {
  movers: readonly Pick<BridgeMover, "marketValue" | "changePct">[];
  totalAum: number;
}): { dayChange: number; dayChangePct: number } | null {
  const hasQuote = input.movers.some(
    (mover) =>
      Number.isFinite(mover.changePct) &&
      Number.isFinite(mover.marketValue) &&
      mover.marketValue > 0,
  );
  if (!hasQuote) return null;
  return resolveBridgeDayChange(input);
}

/** |Day change| must clear max(floor €, share of AUM) before drivers show. */
export const BRIDGE_DAY_DRIVERS_MIN_ABS = 25;
export const BRIDGE_DAY_DRIVERS_MIN_AUM_SHARE = 0.001;
/** Per-name |contribution| floor so micro positions never headline. */
export const BRIDGE_DAY_DRIVER_MIN_ABS = 10;
export const BRIDGE_DAY_DRIVER_MIN_AUM_SHARE = 0.0005;

/**
 * Merge same-symbol rows (multi-account) so we never show "Mostly AAPL and AAPL".
 * Contributions sum; primary row is the largest |contribution| slice (for href).
 * Compare against that slice, not the running sum — a later lot can still win.
 */
function mergeMoversBySymbol(movers: BridgeMover[]): Array<{
  mover: BridgeMover;
  contribution: number;
}> {
  const byKey = new Map<
    string,
    { mover: BridgeMover; contribution: number; primaryAbs: number }
  >();

  for (const mover of movers) {
    if (
      !Number.isFinite(mover.marketValue) ||
      !Number.isFinite(mover.changePct)
    ) {
      continue;
    }
    const contribution = estimateMoverContribution(mover);
    if (!Number.isFinite(contribution)) continue;

    // BTC rollup already unique; equities key by symbol so multi-account merges.
    const isBtc = mover.fleetView === "btc";
    const key = isBtc ? "btc" : mover.symbol.trim().toUpperCase() || mover.id;
    const canonicalSymbol = isBtc ? "BTC" : key;
    const abs = Math.abs(contribution);

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        mover: { ...mover, symbol: canonicalSymbol },
        contribution,
        primaryAbs: abs,
      });
      continue;
    }
    const preferIncoming = abs > existing.primaryAbs;
    const primary = preferIncoming ? mover : existing.mover;
    byKey.set(key, {
      contribution: existing.contribution + contribution,
      primaryAbs: preferIncoming ? abs : existing.primaryAbs,
      mover: {
        ...primary,
        symbol: canonicalSymbol,
        // Keep rolled-up market value sense for display ranking via contribution.
        marketValue: existing.mover.marketValue + mover.marketValue,
      },
    });
  }

  return [...byKey.values()].map(({ mover, contribution }) => ({
    mover,
    contribution,
  }));
}

/**
 * Top holdings that *explain Tag* (default 3).
 * Same sign as the day's net €, then larger |€| contribution — a red name
 * cannot headline a green Tag (and the reverse). Pass the full tradable set
 * (not top-|%| movers) so large quiet positions can rank. Returns null when
 * the day is flat or no aligned name clears the noise floor.
 */
export function buildBridgeDayDrivers(
  movers: BridgeMover[],
  options: {
    totalAum: number;
    dayChange: number;
    /** Max names under day change (default 3). */
    limit?: number;
  },
): BridgeDayDrivers | null {
  const { totalAum, dayChange, limit = BRIDGE_DAY_DRIVERS_LIMIT } = options;
  if (
    !Number.isFinite(totalAum) ||
    !Number.isFinite(dayChange) ||
    totalAum <= 0 ||
    movers.length === 0 ||
    limit <= 0
  ) {
    return null;
  }

  const dayThreshold = Math.max(
    BRIDGE_DAY_DRIVERS_MIN_ABS,
    totalAum * BRIDGE_DAY_DRIVERS_MIN_AUM_SHARE,
  );
  if (Math.abs(dayChange) < dayThreshold) return null;

  const driverThreshold = Math.max(
    BRIDGE_DAY_DRIVER_MIN_ABS,
    totalAum * BRIDGE_DAY_DRIVER_MIN_AUM_SHARE,
  );

  const daySign = Math.sign(dayChange);
  if (daySign === 0) return null;

  const ranked = mergeMoversBySymbol(movers)
    .filter(
      (row) =>
        Math.abs(row.contribution) >= driverThreshold &&
        Math.sign(row.contribution) === daySign,
    )
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution))
    .slice(0, limit);

  if (ranked.length === 0) return null;

  const items = ranked.map((row) => ({
    symbol: row.mover.symbol,
    href: buildBridgeDayDriverHref(row.mover),
  }));
  const primary = items[0];
  if (!primary) return null;

  return {
    symbols: items.map((item) => item.symbol),
    items,
    href: primary.href,
  };
}
