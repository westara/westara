/**
 * Bridge realized KPI from already-loaded per-owner event groups.
 * Never concatenates two members into one lot stream.
 */

import {
  type CostBasisMethod,
  normalizeCostBasisMethod,
} from "@/lib/captain/ledger/cost-basis-method-shared";
import type { ClosedRoundEvent } from "@/lib/captain/reports/closed-positions-from-logbook-shared";
import {
  computeRealizedSlicesFromEvents,
  summarizeRealizedSlices,
} from "@/lib/captain/reports/realized-from-logbook-shared";

export type BridgeRealizedKpi = {
  realizedYtdPnl: number | null;
  realizedYtdPct: number | null;
  realizedYtdYear: number | null;
  realizedAllTimePnl: number | null;
  realizedAllTimePct: number | null;
  realizedSellCount: number | null;
};

export const EMPTY_BRIDGE_REALIZED_KPI: BridgeRealizedKpi = {
  realizedYtdPnl: null,
  realizedYtdPct: null,
  realizedYtdYear: null,
  realizedAllTimePnl: null,
  realizedAllTimePct: null,
  realizedSellCount: null,
};

export type BridgeRealizedOwnerGroup = {
  userId: string;
  events: readonly ClosedRoundEvent[];
};

export function realizedKpiYtdYearBerlin(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
    }).format(now),
  );
}

function yearFromSellDate(sellDate: string): number {
  return Number(sellDate.slice(0, 4));
}

/** Per-person FIFO/average, then sum slices. Zero sells are 0, not null. */
export function realizedKpiFromOwnerGroups(
  groups: readonly BridgeRealizedOwnerGroup[],
  methods: ReadonlyMap<string, CostBasisMethod>,
  now = new Date(),
): BridgeRealizedKpi {
  const slices = [];
  for (const group of groups) {
    const method =
      methods.get(group.userId) ?? normalizeCostBasisMethod(undefined);
    slices.push(...computeRealizedSlicesFromEvents([...group.events], method));
  }
  const allTotals = summarizeRealizedSlices(slices);
  const ytdYear = realizedKpiYtdYearBerlin(now);
  const ytdSlices = slices.filter(
    (slice) => yearFromSellDate(slice.sellDate) === ytdYear,
  );
  const ytdTotals = summarizeRealizedSlices(ytdSlices);
  return {
    realizedYtdPnl: ytdTotals.totalNetPnl,
    realizedYtdPct: ytdTotals.netPct,
    realizedYtdYear: ytdYear,
    realizedAllTimePnl: allTotals.totalNetPnl,
    realizedAllTimePct: allTotals.netPct,
    realizedSellCount: allTotals.count,
  };
}
