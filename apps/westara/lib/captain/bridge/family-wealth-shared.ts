/** Client-safe family wealth overview — portfolio + household in one calm view. */

export type {
  FamilyWealthEncouragementInput,
  FamilyWealthOverview,
} from "@/lib/captain/bridge/family-wealth-overview-shared";
export {
  bridgeNetWorthPointDelta,
  buildFamilyWealthEncouragementLine,
  computeFamilyWealthTrendPct,
  familyWealthHasSignal,
  familyWealthTrendFromTape,
  familyWealthTrendFromValues,
  meanBridgeNetWorthValues,
} from "@/lib/captain/bridge/family-wealth-overview-shared";
export type {
  AumTapePoint,
  BridgeHeroTreasury,
  BridgeLiveAumTapeSplit,
  BridgeNetWorthScope,
  BridgeNetWorthTrend,
  FamilyWealthTrendDirection,
} from "@/lib/captain/bridge/family-wealth-scope-shared";
export {
  bridgeHeroDayChangePct,
  bridgeInvestedAum,
  bridgeInvestedHoldingsAum,
  bridgeLiveAumSplitFromBook,
  bridgeLiveBookAum,
  bridgeLiveMarketAum,
  bridgeNetWorthIlliquidOffset,
  bridgeNetWorthScopeForFocus,
  bridgeScopedWealthTotal,
  scopeBridgeAumTape,
} from "@/lib/captain/bridge/family-wealth-scope-shared";
export type { BridgeNetWorthSeriesPoint } from "@/lib/captain/bridge/family-wealth-series-shared";
export {
  BRIDGE_NET_WORTH_SERIES_PAD,
  BRIDGE_NET_WORTH_SERIES_VIEW_H,
  BRIDGE_NET_WORTH_SERIES_VIEW_W,
  BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN,
  bridgeNetWorthMeanY,
  buildBridgeNetWorthSeriesAreaPath,
  buildBridgeNetWorthSeriesPoints,
  buildBridgeNetWorthSeriesPolyline,
  buildBridgeNetWorthSeriesSmoothLinePath,
  buildBridgeNetWorthSeriesStrokeEnd,
  formatBridgeNetWorthTrendHover,
  nearestBridgeNetWorthSeriesIndex,
} from "@/lib/captain/bridge/family-wealth-series-shared";
export {
  adjustAumSeriesForCompositionJumps,
  adjustAumTapeForCompositionJumps,
  BRIDGE_AUM_DROPOUT_MOVE_PCT,
  BRIDGE_AUM_HOLE_DAYS,
  BRIDGE_AUM_LEAD_IN_PCT,
  BRIDGE_AUM_PRICED_COST_RATIO,
  BRIDGE_AUM_RETURN_PCT,
  BRIDGE_AUM_UNMARKED_COST_RATIO,
  BRIDGE_NET_WORTH_FLOW_JUMP_PCT,
  BRIDGE_NET_WORTH_SLEEVE_DOMINANCE,
  BRIDGE_NET_WORTH_SLEEVE_JUMP_PCT,
  bridgeNetWorthPlotValues,
  isBridgeNetWorthCompositionJump,
  offsetBridgeNetWorthTrend,
  overlayLiveBridgeAumTape,
  reconcileStatementMarksOnTape,
  repairBridgeAumTape,
  shiftBridgeNetWorthLevels,
} from "@/lib/captain/bridge/family-wealth-tape-shared";
export {
  formatBridgeNetWorthTrendAria,
  formatBridgeNetWorthTrendDirectionWord,
  formatBridgeNetWorthTrendLabel,
  formatBridgeNetWorthTrendPct,
  formatBridgeNetWorthTrendPeriodLabel,
  formatBridgeNetWorthTrendRangeChip,
  formatBridgeNetWorthTrendSparkAria,
  formatBridgeNetWorthTrendWindowChip,
  isBridgeNetWorthTrendSparse,
} from "@/lib/captain/bridge/family-wealth-trend-copy-shared";
export type { BridgeNetWorthWindow } from "@/lib/captain/bridge/family-wealth-window-shared";
export {
  BRIDGE_NET_WORTH_RECORD_START_GAP_DAYS,
  BRIDGE_NET_WORTH_WINDOW_DEFAULT,
  BRIDGE_NET_WORTH_WINDOW_STORAGE_KEY,
  BRIDGE_NET_WORTH_WINDOWS,
  bridgeNetWorthRecordStartDate,
  bridgeNetWorthTodayYmd,
  bridgeNetWorthWindowHasSeries,
  bridgeNetWorthWindowSliceKey,
  bridgeNetWorthWindowStartDate,
  listBridgeNetWorthWindows,
  parseBridgeNetWorthWindow,
  readBridgeNetWorthWindow,
  resolveBridgeNetWorthWindow,
  sliceBridgeNetWorthTrend,
  subscribeBridgeNetWorthWindow,
  writeBridgeNetWorthWindow,
} from "@/lib/captain/bridge/family-wealth-window-shared";
