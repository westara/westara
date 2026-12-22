/** Client-safe 30-day treasury sleeve sparks — derived from AUM snapshots. */

import { sparklineTrend } from "@/lib/captain/fleet/sparkline-shared";
import type { AumSeriesPoint } from "@/lib/captain/reports/aum-series-shared";

export const BRIDGE_TREASURY_SPARK_VIEW_W = 64;
export const BRIDGE_TREASURY_SPARK_VIEW_H = 12;

export type BridgeTreasurySleeveId = "equities" | "cash" | "btc";

export type BridgeLiveTreasurySleeves = {
  cashAum: number;
  btcAum: number;
  equitiesAum: number;
};

export type BridgeTreasurySleeveSparks = {
  equities: number[] | null;
  cash: number[] | null;
  btc: number[] | null;
};

export const EMPTY_BRIDGE_TREASURY_SLEEVE_SPARKS: BridgeTreasurySleeveSparks = {
  equities: null,
  cash: null,
  btc: null,
};

export function btcAumFromSeriesPoint(
  point: Pick<AumSeriesPoint, "totalAum" | "btcWeight">,
): number | null {
  if (point.btcWeight == null || !Number.isFinite(point.btcWeight)) return null;
  if (!Number.isFinite(point.totalAum) || point.totalAum < 0) return null;
  return (point.totalAum * point.btcWeight) / 100;
}

export function cashAumFromSeriesPoint(
  point: Pick<AumSeriesPoint, "cashAum">,
): number | null {
  if (point.cashAum == null || !Number.isFinite(point.cashAum)) return null;
  return point.cashAum;
}

/** Aktien residual — only when BTC (and cash or invested) are known. */
export function equitiesAumFromSeriesPoint(
  point: Pick<
    AumSeriesPoint,
    "totalAum" | "cashAum" | "investedAum" | "btcWeight"
  >,
): number | null {
  const btc = btcAumFromSeriesPoint(point);
  if (btc == null) return null;
  if (point.investedAum != null && Number.isFinite(point.investedAum)) {
    return Math.max(0, point.investedAum - btc);
  }
  const cash = cashAumFromSeriesPoint(point);
  if (cash == null || !Number.isFinite(point.totalAum)) return null;
  return Math.max(0, point.totalAum - cash - btc);
}

function collectSleeveValues(
  points: readonly AumSeriesPoint[],
  pick: (point: AumSeriesPoint) => number | null,
): number[] | null {
  const values: number[] = [];
  for (const point of points) {
    const value = pick(point);
    if (value == null || !Number.isFinite(value)) continue;
    values.push(value);
  }
  return values.length >= 2 ? values : null;
}

export function buildBridgeTreasurySleeveSparks(
  points: readonly AumSeriesPoint[],
): BridgeTreasurySleeveSparks {
  return {
    equities: collectSleeveValues(points, equitiesAumFromSeriesPoint),
    cash: collectSleeveValues(points, cashAumFromSeriesPoint),
    btc: collectSleeveValues(points, btcAumFromSeriesPoint),
  };
}

export function overlayLiveTreasurySleeveTape(
  series: readonly AumSeriesPoint[],
  live: BridgeLiveTreasurySleeves | undefined,
  todayYmd: string,
): AumSeriesPoint[] {
  const tape = series.map((point) => ({ ...point }));
  if (!live) return tape;
  const cashAum = Number.isFinite(live.cashAum) ? live.cashAum : 0;
  const btcAum = Number.isFinite(live.btcAum) ? live.btcAum : 0;
  const equitiesAum = Number.isFinite(live.equitiesAum) ? live.equitiesAum : 0;
  const totalAum = cashAum + btcAum + equitiesAum;
  if (!(totalAum > 0)) return tape;
  const livePoint: AumSeriesPoint = {
    date: todayYmd,
    totalAum,
    dayChange: null,
    dayChangePct: null,
    cashAum,
    investedAum: btcAum + equitiesAum,
    btcWeight: (btcAum / totalAum) * 100,
  };
  const last = tape[tape.length - 1];
  if (last?.date === todayYmd) {
    tape[tape.length - 1] = livePoint;
    return tape;
  }
  if (!last || last.date < todayYmd) tape.push(livePoint);
  return tape;
}

export function bridgeTreasurySleeveSparkDirection(
  values: number[] | null,
): "up" | "down" | "flat" {
  if (!values || values.length < 2) return "flat";
  return sparklineTrend(values);
}
