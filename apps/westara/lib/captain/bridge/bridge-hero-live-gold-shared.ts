/** Live Übersicht gold: overlay bar-stats only when the total actually moved. */

import { quotedBridgeDayChange } from "@/lib/captain/bridge/bridge-shared";
import { bridgeHeroDayChangePct } from "@/lib/captain/bridge/family-wealth-shared";

export const BRIDGE_HERO_LIVE_REFETCH_DEBOUNCE_MS = 15_000;

export type BridgeHeroLiveGoldDecision = {
  replaceHero: boolean;
  refreshPage: boolean;
};

export type BridgeHeroLiveBarStats = {
  totalAum: number;
  /** Finite quote, `null` when bar-stats omits Tag, omitted to keep painted. */
  dayChange?: number | null;
  dayChangePct?: number | null;
};

export type BridgeHeroPaintedGold = {
  totalAum: number;
  dayChange: number | null;
  dayChangePct: number | null;
};

export function goldTotalCents(value: number): number {
  return Math.round(value * 100);
}

export function shouldRefetchBridgeHeroLiveGold(input: {
  nowMs: number;
  lastRefetchMs: number | null;
  documentHidden: boolean;
  debounceMs?: number;
}): boolean {
  if (input.documentHidden) return false;
  const debounceMs = input.debounceMs ?? BRIDGE_HERO_LIVE_REFETCH_DEBOUNCE_MS;
  if (
    input.lastRefetchMs != null &&
    input.nowMs - input.lastRefetchMs < debounceMs
  ) {
    return false;
  }
  return true;
}

/**
 * Replace the painted Gesamt (and refresh the morning snapshot) only when
 * bar-stats gold differs. Unchanged total → no overlay, no router.refresh.
 */
export function decideBridgeHeroLiveGold(input: {
  paintedTotal: number;
  liveTotal: number | null | undefined;
}): BridgeHeroLiveGoldDecision {
  if (
    typeof input.liveTotal !== "number" ||
    !Number.isFinite(input.liveTotal)
  ) {
    return { replaceHero: false, refreshPage: false };
  }
  if (!Number.isFinite(input.paintedTotal)) {
    return { replaceHero: false, refreshPage: false };
  }
  const changed =
    goldTotalCents(input.paintedTotal) !== goldTotalCents(input.liveTotal);
  return { replaceHero: changed, refreshPage: changed };
}

export function readBridgeHeroLiveBarStats(
  payload: unknown,
): BridgeHeroLiveBarStats | null {
  if (!payload || typeof payload !== "object") return null;
  const row = payload as Record<string, unknown>;
  if (row.ok !== true) return null;
  // Empty bar-stats still send ok:true + totalAum:0. Do not overlay that onto a painted hero.
  if (row.hasFleetData !== true) return null;
  if (typeof row.totalAum !== "number" || !Number.isFinite(row.totalAum)) {
    return null;
  }
  const live: BridgeHeroLiveBarStats = { totalAum: row.totalAum };
  const dayChange = readLiveQuotedDayField(row, "dayChange");
  const dayChangePct = readLiveQuotedDayField(row, "dayChangePct");
  if (dayChange !== undefined) live.dayChange = dayChange;
  if (dayChangePct !== undefined) live.dayChangePct = dayChangePct;
  return live;
}

function readLiveQuotedDayField(
  row: Record<string, unknown>,
  key: "dayChange" | "dayChangePct",
): number | null | undefined {
  if (!(key in row)) return undefined;
  const value = row[key];
  if (value === null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return undefined;
}

/**
 * Overlay live gold when it differs from painted, unless painted has already
 * moved to a third total (newer RSC / mutation) that is not the live figure.
 */
export function resolveBridgeHeroLiveOverlay(input: {
  enabled: boolean;
  painted: BridgeHeroPaintedGold;
  live: BridgeHeroLiveBarStats | null;
  baselinePaintedCents: number | null;
}): BridgeHeroPaintedGold | null {
  if (!input.enabled || !input.live) return null;
  const paintedCents = goldTotalCents(input.painted.totalAum);
  const liveCents = goldTotalCents(input.live.totalAum);
  if (paintedCents === liveCents) return null;
  if (
    input.baselinePaintedCents != null &&
    paintedCents !== input.baselinePaintedCents &&
    paintedCents !== liveCents
  ) {
    return null;
  }
  const decision = decideBridgeHeroLiveGold({
    paintedTotal: input.painted.totalAum,
    liveTotal: input.live.totalAum,
  });
  if (!decision.replaceHero) return null;
  return applyBridgeHeroLiveOverlay(input.painted, input.live);
}

export function bridgeHeroLiveRefreshPair(
  paintedTotal: number,
  liveTotal: number,
): string {
  return `${goldTotalCents(paintedTotal)}:${goldTotalCents(liveTotal)}`;
}

export function applyBridgeHeroLiveOverlay(
  painted: BridgeHeroPaintedGold,
  live: BridgeHeroLiveBarStats,
): BridgeHeroPaintedGold {
  const quoted = quotedBridgeDayChange(live.dayChange, live.dayChangePct);
  const liveOmitsTag =
    live.dayChange === undefined && live.dayChangePct === undefined;
  if (liveOmitsTag) {
    return {
      totalAum: live.totalAum,
      dayChange: painted.dayChange,
      dayChangePct: painted.dayChangePct,
    };
  }
  // Heute % follows the gold it sits under, not bar-stats'
  // quoted-book %. The euro stays the quoted tradable P&L.
  return {
    totalAum: live.totalAum,
    dayChange: quoted?.dayChange ?? null,
    dayChangePct: quoted ? bridgeHeroDayChangePct(quoted, live.totalAum) : null,
  };
}
