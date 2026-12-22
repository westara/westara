import "server-only";

import {
  type BridgeLiveTreasurySleeves,
  type BridgeTreasurySleeveSparks,
  buildBridgeTreasurySleeveSparks,
  EMPTY_BRIDGE_TREASURY_SLEEVE_SPARKS,
  overlayLiveTreasurySleeveTape,
} from "@/lib/captain/bridge/bridge-treasury-spark-shared";
import {
  type AumTapePoint,
  type BridgeNetWorthScope,
  type BridgeNetWorthTrend,
  bridgeNetWorthIlliquidOffset,
  bridgeNetWorthTodayYmd,
  familyWealthTrendFromTape,
  reconcileStatementMarksOnTape,
  repairBridgeAumTape,
  scopeBridgeAumTape,
  shiftBridgeNetWorthLevels,
} from "@/lib/captain/bridge/family-wealth-shared";
import { loadHouseholdCashFlowDays } from "@/lib/captain/bridge/household-cash-history";
import { composeBridgeAumTape } from "@/lib/captain/bridge/household-cash-history-shared";
import { getAumSeries } from "@/lib/captain/reports/aum-series";
import { stampTodayAumSnapshotBreakdown } from "@/lib/captain/reports/aum-snapshot-stamp";
import { loadStatementSleeveTapeHistory } from "@/lib/captain/statements/statement-query";
import type { HouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

export type { BridgeLiveTreasurySleeves, BridgeTreasurySleeveSparks };

export type BridgeLiveAumSplit = {
  cashAum: number;
  investedAum: number;
  /** Strategien Endwert, beside invested (see `bridgeLiveAumSplitFromBook`). */
  statementAum?: number;
  /** Hero book before illiquid and loans (see `bridgeLiveAumSplitFromBook`). */
  bookAum?: number;
  positionCount: number;
  /** Included illiquid nets — lifts plot/hover to gold total wealth. */
  illiquidNet?: number;
};

/** Trailing-year tape with today's live book (hero) and sleeves pinned. */
export async function loadBridgeAumTape(
  userId: string,
  hasFleetData: boolean,
  live?: BridgeLiveAumSplit,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<AumTapePoint[] | null> {
  if (!hasFleetData) return null;

  const stampOwnSnapshot =
    personFilter.kind === "me" ||
    (personFilter.kind === "person" && personFilter.userId === userId);
  const todayYmd = bridgeNetWorthTodayYmd();
  const [aumSeries, cashFlows, sleeveHistory] = await Promise.all([
    getAumSeries(userId, "1y", personFilter),
    loadHouseholdCashFlowDays(userId, personFilter, todayYmd),
    loadStatementSleeveTapeHistory(userId, personFilter),
    live && stampOwnSnapshot
      ? // Cash and invested only. A legacy night's total may not hold
        // Strategien, so it gets no Strategien figure (2026-12-21).
        stampTodayAumSnapshotBreakdown(userId, {
          cashAum: live.cashAum,
          investedAum: live.investedAum,
          positionCount: live.positionCount,
        })
      : Promise.resolve(false),
  ]);
  const reconciled = reconcileStatementMarksOnTape(aumSeries, sleeveHistory);
  return composeBridgeAumTape(reconciled, live, cashFlows, todayYmd);
}

/** Plot one book from an already loaded tape. Illiquid lifts unified only. */
export function bridgeNetWorthTrendFromTape(
  tape: readonly AumTapePoint[],
  scope: BridgeNetWorthScope = "unified",
  illiquidNet?: number,
): BridgeNetWorthTrend | null {
  const scoped = scopeBridgeAumTape(repairBridgeAumTape(tape), scope);
  if (scoped.length < 2) return null;

  const {
    trendPct,
    trendDirection,
    values: trendValues,
    levels,
    dates: trendDates,
  } = familyWealthTrendFromTape(scoped);
  return {
    trendValues,
    trendLevels: shiftBridgeNetWorthLevels(
      levels,
      bridgeNetWorthIlliquidOffset(scope, illiquidNet),
    ),
    trendDates,
    trendPct,
    trendDirection,
  };
}

/** Trailing-year AUM series for Bridge — client slices 30d / YTD / 1y. */
export async function getBridgeNetWorthTrend(
  userId: string,
  hasFleetData: boolean,
  live?: BridgeLiveAumSplit,
  personFilter: HouseholdPersonFilter = { kind: "all" },
  scope: BridgeNetWorthScope = "unified",
): Promise<BridgeNetWorthTrend | null> {
  const tape = await loadBridgeAumTape(
    userId,
    hasFleetData,
    live,
    personFilter,
  );
  if (!tape) return null;
  return bridgeNetWorthTrendFromTape(tape, scope, live?.illiquidNet);
}

/** 30-day sleeve EUR sparks from the same AUM tape Gesamt uses. */
export async function getBridgeTreasurySleeveSparks(
  userId: string,
  hasFleetData: boolean,
  live?: BridgeLiveTreasurySleeves,
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<BridgeTreasurySleeveSparks> {
  if (!hasFleetData) return EMPTY_BRIDGE_TREASURY_SLEEVE_SPARKS;
  const series = await getAumSeries(userId, "30d", personFilter);
  const tape = overlayLiveTreasurySleeveTape(
    series,
    live,
    bridgeNetWorthTodayYmd(),
  );
  return buildBridgeTreasurySleeveSparks(tape);
}
