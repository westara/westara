import type { FamilyWealthTrendDirection } from "@/lib/captain/bridge/family-wealth-scope-shared";
import { BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN } from "@/lib/captain/bridge/family-wealth-series-shared";
import type { BridgeNetWorthWindow } from "@/lib/captain/bridge/family-wealth-window-shared";
import { BRIDGE_NET_WORTH_WINDOW_DEFAULT } from "@/lib/captain/bridge/family-wealth-window-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import {
  EN_FAMILY_WEALTH_COPY_EXPORT,
  formatFamilyWealthMessage,
} from "@/lib/captain/core/family-wealth-copy-shared";
import { formatSignedPct } from "@/lib/captain/core/formatters";

/** True when series is too short to honestly label as a full 30-day window. */
export function isBridgeNetWorthTrendSparse(pointCount: number): boolean {
  return pointCount < BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN;
}

/** Period label for the live series — window name, or honest sparse 30-day wording. */
export function formatBridgeNetWorthTrendPeriodLabel(
  pointCount: number,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  windowId: BridgeNetWorthWindow = BRIDGE_NET_WORTH_WINDOW_DEFAULT,
): string {
  if (windowId === "ytd") return copy.bridgeNetWorthTrendPeriodYtd;
  if (windowId === "1y") return copy.bridgeNetWorthTrendPeriod1y;
  return isBridgeNetWorthTrendSparse(pointCount)
    ? copy.bridgeNetWorthTrendPeriodSparse
    : copy.bridgeNetWorthTrendPeriod;
}

export function formatBridgeNetWorthTrendWindowChip(
  windowId: BridgeNetWorthWindow,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  if (windowId === "ytd") return copy.bridgeNetWorthTrendWindowYtd;
  if (windowId === "1y") return copy.bridgeNetWorthTrendWindow1y;
  return copy.bridgeNetWorthTrendWindow30d;
}

/**
 * Chip under the line. A 30-day window with fewer than
 * {@link BRIDGE_NET_WORTH_TREND_FULL_SERIES_MIN} points says “Since start”.
 * When the active window starts later than its name (YTD from July), the
 * chip names that first day instead of a second caption under the pills.
 */
export function formatBridgeNetWorthTrendRangeChip(
  windowId: BridgeNetWorthWindow,
  pointCount: number,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  /** Full chip text when history starts later (“Seit 01.07.2026”). */
  recordSinceLabel?: string | null,
): string {
  const since = recordSinceLabel?.trim() ?? "";
  if (since) return since;
  if (windowId === "30d" && isBridgeNetWorthTrendSparse(pointCount)) {
    return copy.bridgeNetWorthTrendPeriodSparse;
  }
  return formatBridgeNetWorthTrendWindowChip(windowId, copy);
}

/** One-word direction whisper (Growing / Down / Steady) — no percentage. */
export function formatBridgeNetWorthTrendDirectionWord(
  direction: FamilyWealthTrendDirection,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
): string {
  if (direction === "up") return copy.bridgeNetWorthTrendDirectionUp;
  if (direction === "down") return copy.bridgeNetWorthTrendDirectionDown;
  return copy.bridgeNetWorthTrendDirectionSteady;
}

/** Mono hero: signed % only; null → building line for the value slot. */
export function formatBridgeNetWorthTrendPct(
  trendPct: number | null,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale?: string,
): string {
  if (trendPct == null) return copy.bridgeNetWorthTrendBuilding;
  return formatSignedPct(trendPct, formatLocale);
}

/**
 * PDF / narrative one-liner (still used by household snapshot export).
 * Live Bridge UI prefers period + mono % + direction word instead.
 */
export function formatBridgeNetWorthTrendLabel(
  trendPct: number | null,
  direction: FamilyWealthTrendDirection,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  formatLocale?: string,
): string {
  if (trendPct == null) return copy.snapshotPdfTrendBuilding;
  const signed = formatSignedPct(trendPct, formatLocale);
  if (direction === "up") {
    return formatFamilyWealthMessage(copy.snapshotPdfTrendGrowing, {
      pct: signed,
    });
  }
  if (direction === "down") {
    return formatFamilyWealthMessage(copy.snapshotPdfTrendDown, {
      pct: signed,
    });
  }
  return formatFamilyWealthMessage(copy.snapshotPdfTrendSteady, {
    pct: signed,
  });
}

/** Sparkline aria — wealth + period + direction (not Fleet “price”). */
export function formatBridgeNetWorthTrendSparkAria(params: {
  pointCount: number;
  direction: FamilyWealthTrendDirection;
  copy?: FamilyWealthCopy;
  windowId?: BridgeNetWorthWindow;
}): string {
  const copy = params.copy ?? EN_FAMILY_WEALTH_COPY_EXPORT;
  return formatFamilyWealthMessage(copy.bridgeNetWorthTrendSparkAria, {
    period: formatBridgeNetWorthTrendPeriodLabel(
      params.pointCount,
      copy,
      params.windowId,
    ),
    direction: formatBridgeNetWorthTrendDirectionWord(params.direction, copy),
  });
}

/** Combined aria for the live series card (period · direction · pct + series). */
export function formatBridgeNetWorthTrendAria(params: {
  pointCount: number;
  trendPct: number | null;
  direction: FamilyWealthTrendDirection;
  copy?: FamilyWealthCopy;
  formatLocale?: string;
  windowId?: BridgeNetWorthWindow;
}): string {
  const copy = params.copy ?? EN_FAMILY_WEALTH_COPY_EXPORT;
  const period = formatBridgeNetWorthTrendPeriodLabel(
    params.pointCount,
    copy,
    params.windowId,
  );
  const direction = formatBridgeNetWorthTrendDirectionWord(
    params.direction,
    copy,
  );
  const pct = formatBridgeNetWorthTrendPct(
    params.trendPct,
    copy,
    params.formatLocale,
  );
  const headline = formatFamilyWealthMessage(copy.bridgeNetWorthTrendAria, {
    period,
    direction,
    pct,
  });
  const series = formatBridgeNetWorthTrendSparkAria({
    pointCount: params.pointCount,
    direction: params.direction,
    copy,
    windowId: params.windowId,
  });
  return `${headline}. ${series}`;
}
