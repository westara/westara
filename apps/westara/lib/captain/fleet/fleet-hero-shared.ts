import { largestRemainderPercents } from "@/lib/captain/bridge/treasury-shared";
import { fleetUnrealizedPctFromCost } from "@/lib/captain/fleet/fleet-focus-shared";
import {
  computeFleetTotals,
  type FleetRow,
  type FleetSleeveTab,
  fleetPositionTitle,
  sumFleetMarketValue,
} from "@/lib/captain/fleet/fleet-shared";

/** Anlagen, Bargeld, Bitcoin, XBT. Same sleeves as the table filter. */
export const FLEET_SLEEVE_FILTER_ORDER = [
  "equities",
  "cash",
  "btc",
  "xbt",
  "statement",
] as const satisfies readonly FleetSleeveTab[];

/** Gains use the right 70% of the axis. Losses use the left 30%. */
export const FLEET_CONTRIBUTION_GAIN_AXIS = 70;
export const FLEET_CONTRIBUTION_LOSS_AXIS = 30;

/** Largest gains, and largest losses, kept as their own rows. */
export const FLEET_CONTRIBUTION_SIDE_CAP = 5;

/**
 * Sessions back in the sparkline for a 60-day place check.
 * 252 sessions a year is about 42 sessions in 60 calendar days.
 * The series has no dates, so a shorter run is not a 60-day mark.
 */
export const FLEET_CONTRIBUTION_RANK_SESSIONS = 42;

export type FleetHeroFigures = {
  /** Open P&L of equities and Bitcoin. Cash is excluded. */
  unrealizedPnl: number;
  unrealizedPct: number | null;
  marketValue: number;
  costBasis: number;
  cashValue: number;
  hasCash: boolean;
};

type FleetHeroRows = {
  equities: readonly FleetRow[];
  cash: readonly FleetRow[];
  btc: readonly FleetRow[];
  xbt?: readonly FleetRow[];
  statement?: readonly FleetRow[];
};

/**
 * Unrealisiert for the book that has a gain or loss.
 * Cash stays out of Wert, Einstand, and the percent.
 */
export function fleetHeroFigures(
  rows: FleetHeroRows,
  report?: { marketValue?: number; unrealizedPnl?: number; costBasis?: number },
): FleetHeroFigures {
  const tradable = computeFleetTotals([
    ...rows.equities,
    ...rows.btc,
    ...(rows.xbt ?? []),
  ]);
  const statement = computeFleetTotals([...(rows.statement ?? [])]);
  const unrealizedPnl =
    tradable.unrealizedPnl +
    statement.unrealizedPnl +
    (report?.unrealizedPnl ?? 0);
  const costBasis =
    tradable.costBasis + statement.costBasis + (report?.costBasis ?? 0);
  const marketValue =
    tradable.marketValue + statement.marketValue + (report?.marketValue ?? 0);
  return {
    unrealizedPnl,
    unrealizedPct: fleetUnrealizedPctFromCost(unrealizedPnl, costBasis),
    marketValue,
    costBasis,
    cashValue: sumFleetMarketValue([...rows.cash]),
    hasCash: rows.cash.length > 0,
  };
}

export type FleetContributionSide = "gain" | "loss" | "flat";

export type FleetContributionBar = {
  id: string;
  label: string;
  pnl: number;
  /** Width inside the full axis, already scaled to the gain or loss side. */
  widthPct: number;
  side: FleetContributionSide;
  /** The folded middle row only: how many positions it nets. */
  count?: number;
};

export function fleetContributionWidthPct(pnl: number, maxAbs: number): number {
  if (!(maxAbs > 0) || !Number.isFinite(pnl) || pnl === 0) return 0;
  const span =
    pnl > 0 ? FLEET_CONTRIBUTION_GAIN_AXIS : FLEET_CONTRIBUTION_LOSS_AXIS;
  return (Math.abs(pnl) / maxAbs) * span;
}

type ContributionSource = Pick<
  FleetRow,
  "id" | "symbol" | "name" | "accountName" | "unrealizedPnl" | "assetClass"
>;

/** Position bars for equities and Bitcoin, largest contribution first. */
export function fleetContributionBars(
  rows: readonly ContributionSource[],
): FleetContributionBar[] {
  const tradable = rows.filter((row) => row.assetClass !== "cash");
  const titled = tradable.map((row) => ({
    row,
    title: fleetPositionTitle(row),
    pnl: Number.isFinite(row.unrealizedPnl ?? Number.NaN)
      ? (row.unrealizedPnl as number)
      : 0,
  }));
  const titleCount = new Map<string, number>();
  for (const item of titled) {
    titleCount.set(item.title, (titleCount.get(item.title) ?? 0) + 1);
  }
  const maxAbs = titled.reduce(
    (max, item) => Math.max(max, Math.abs(item.pnl)),
    0,
  );

  return titled
    .map((item) => {
      const shared = (titleCount.get(item.title) ?? 0) > 1;
      const account = item.row.accountName.trim();
      const label =
        shared && account.length > 0
          ? `${item.title} · ${account}`
          : item.title;
      const side: FleetContributionSide =
        item.pnl > 0 ? "gain" : item.pnl < 0 ? "loss" : "flat";
      return {
        id: item.row.id,
        label,
        pnl: item.pnl,
        widthPct: fleetContributionWidthPct(item.pnl, maxAbs),
        side,
      };
    })
    .sort((a, b) => b.pnl - a.pnl || a.label.localeCompare(b.label));
}

/**
 * Five largest gains and five largest losses stay as rows.
 * Everything else — the smaller positions between those ends — is one
 * signed net bar, so a large loss is never folded away.
 */
export function fleetContributionWindow(
  bars: readonly FleetContributionBar[],
): {
  visible: FleetContributionBar[];
  rest: FleetContributionBar | null;
} {
  const cap = FLEET_CONTRIBUTION_SIDE_CAP;
  const gainIds = new Set(
    bars
      .filter((bar) => bar.pnl > 0)
      .slice(0, cap)
      .map((bar) => bar.id),
  );
  const lossIds = new Set(
    bars
      .filter((bar) => bar.pnl < 0)
      .slice(-cap)
      .map((bar) => bar.id),
  );
  const visible = bars.filter(
    (bar) => gainIds.has(bar.id) || lossIds.has(bar.id),
  );
  const folded = bars.filter(
    (bar) => !gainIds.has(bar.id) && !lossIds.has(bar.id),
  );
  if (folded.length === 0) {
    return { visible, rest: null };
  }
  const pnl = folded.reduce((sum, bar) => sum + bar.pnl, 0);
  const maxAbs = bars.reduce((max, bar) => Math.max(max, Math.abs(bar.pnl)), 0);
  const side: FleetContributionSide =
    pnl > 0 ? "gain" : pnl < 0 ? "loss" : "flat";
  const lane =
    side === "gain"
      ? FLEET_CONTRIBUTION_GAIN_AXIS
      : side === "loss"
        ? FLEET_CONTRIBUTION_LOSS_AXIS
        : 0;
  return {
    visible,
    rest: {
      id: "rest",
      label: "",
      pnl,
      widthPct: Math.min(lane, fleetContributionWidthPct(pnl, maxAbs)),
      side,
      count: folded.length,
    },
  };
}

/** Gains, then the middle net, then losses. Cash stays outside this list. */
export function fleetContributionDisplay(
  bars: readonly FleetContributionBar[],
): FleetContributionBar[] {
  const { visible, rest } = fleetContributionWindow(bars);
  const gains = visible.filter((bar) => bar.pnl > 0);
  const losses = visible.filter((bar) => bar.pnl < 0);
  if (!rest) return [...gains, ...losses];
  return [...gains, rest, ...losses];
}

type ContributionRankSource = Pick<
  FleetRow,
  | "id"
  | "symbol"
  | "name"
  | "accountName"
  | "unrealizedPnl"
  | "assetClass"
  | "marketValue"
  | "sparklineCloses"
>;

/**
 * Open P&L if today's value is scaled by the close about 60 days ago.
 * Quantity and cost stay as they are now. This is not a rebuilt trade book.
 * Returns null when the series cannot support that mark.
 */
function contributionPnlAbout60DaysAgo(
  row: Pick<FleetRow, "unrealizedPnl" | "marketValue" | "sparklineCloses">,
): number | null {
  const closes = row.sparklineCloses;
  const back = FLEET_CONTRIBUTION_RANK_SESSIONS;
  if (closes.length <= back) return null;
  const closeNow = closes[closes.length - 1];
  const closeThen = closes[closes.length - 1 - back];
  if (closeNow == null || closeThen == null) return null;
  if (!Number.isFinite(closeNow) || !(closeNow > 0)) return null;
  if (!Number.isFinite(closeThen) || !(closeThen > 0)) return null;
  const market = row.marketValue;
  if (market == null || !Number.isFinite(market) || !(market > 0)) return null;
  const pnlNow = Number.isFinite(row.unrealizedPnl ?? Number.NaN)
    ? (row.unrealizedPnl as number)
    : 0;
  const pnlThen = pnlNow + market * (closeThen / closeNow - 1);
  return Number.isFinite(pnlThen) ? pnlThen : null;
}

/**
 * Places moved in the contribution list versus about 60 days ago.
 * Positive means the row sits higher now. Unchanged rows are omitted.
 * A name we cannot mark keeps today's contribution, so it does not jump,
 * and it gets no entry.
 */
export function fleetContributionRankMoves(
  rows: readonly ContributionRankSource[],
): ReadonlyMap<string, number> {
  const bars = fleetContributionBars(rows);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const ranked = bars.map((bar) => {
    const source = byId.get(bar.id);
    const thenPnl = source ? contributionPnlAbout60DaysAgo(source) : null;
    return {
      id: bar.id,
      label: bar.label,
      thenPnl: thenPnl ?? bar.pnl,
      measured: thenPnl != null,
    };
  });
  const orderThen = ranked.toSorted(
    (a, b) => b.thenPnl - a.thenPnl || a.label.localeCompare(b.label),
  );
  const thenRank = new Map(
    orderThen.map((item, index) => [item.id, index + 1]),
  );
  const moves = new Map<string, number>();
  ranked.forEach((item, index) => {
    if (!item.measured) return;
    const places = (thenRank.get(item.id) ?? index + 1) - (index + 1);
    if (places !== 0) moves.set(item.id, places);
  });
  return moves;
}

/**
 * Sleeve shares of the book. A full book uses the Konten remainder so the
 * labels add to 100. A filtered subset keeps its share of `totalAum` and is
 * not stretched back to 100. A zero XBT sleeve stays on the three-way split.
 */
export function fleetSleeveFilterShares(
  values: {
    equities: number;
    cash: number;
    btc: number;
    xbt?: number;
    statement?: number;
  },
  totalAum: number,
): Record<FleetSleeveTab, number> {
  const xbt = values.xbt ?? 0;
  const statement = values.statement ?? 0;
  const sleeveSum =
    values.equities + values.cash + values.btc + xbt + statement;
  const empty = { equities: 0, cash: 0, btc: 0, xbt: 0, statement: 0 };
  if (!(totalAum > 0) || !(sleeveSum > 0)) return empty;
  const roundTenth = (value: number) => Math.round(value * 10) / 10;
  const tenths = {
    equities: roundTenth((values.equities / totalAum) * 100),
    cash: roundTenth((values.cash / totalAum) * 100),
    btc: roundTenth((values.btc / totalAum) * 100),
    xbt: roundTenth((xbt / totalAum) * 100),
    statement: roundTenth((statement / totalAum) * 100),
  };
  if (
    values.equities < 0 ||
    values.cash < 0 ||
    values.btc < 0 ||
    xbt < 0 ||
    statement < 0
  ) {
    return tenths;
  }
  if (Math.abs(sleeveSum - totalAum) < 0.05) {
    const [equities, cash, btc, xbtPct, statementPct] =
      largestRemainderPercents([
        values.equities,
        values.cash,
        values.btc,
        xbt,
        statement,
      ]);
    return {
      equities: equities ?? 0,
      cash: cash ?? 0,
      btc: btc ?? 0,
      xbt: xbtPct ?? 0,
      statement: statementPct ?? 0,
    };
  }
  return tenths;
}

export type FleetAllocationSegment = {
  id: FleetSleeveTab;
  weightPct: number;
};

/**
 * Allocation bar segments in tab order (Investments, Cash, Bitcoin, Fonds).
 * Same shares as the sleeve tabs; empty sleeves are left out.
 */
export function fleetAllocationSegments(
  values: { equities: number; cash: number; btc: number; statement?: number },
  totalAum: number,
): FleetAllocationSegment[] {
  const shares = fleetSleeveFilterShares(values, totalAum);
  const order: FleetSleeveTab[] = ["equities", "cash", "btc", "statement"];
  return order
    .map((id) => ({ id, weightPct: shares[id] }))
    .filter((segment) => segment.weightPct > 0);
}

/** Map cost-tracked Fonds strategy sleeves into contribution bar sources. */
export function statementSleeveContributionSources(
  sleeves: readonly {
    id: string;
    label: string;
    externalRef?: string | null;
    accountName: string;
    includeInTotal: boolean;
    valueBase: number | null;
    costBasisBase?: number | null;
  }[],
): ContributionRankSource[] {
  return sleeves
    .filter(
      (sleeve) =>
        sleeve.includeInTotal &&
        sleeve.valueBase != null &&
        sleeve.costBasisBase != null &&
        sleeve.costBasisBase > 0,
    )
    .map((sleeve) => ({
      id: sleeve.id,
      symbol: sleeve.externalRef ?? sleeve.label,
      name: sleeve.label,
      accountName: sleeve.accountName,
      unrealizedPnl: (sleeve.valueBase ?? 0) - (sleeve.costBasisBase ?? 0),
      assetClass: "other",
      marketValue: sleeve.valueBase,
      sparklineCloses: [],
    }));
}
