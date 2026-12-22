import { computeFamilyWealthTrendPct } from "@/lib/captain/bridge/family-wealth-overview-shared";
import type { BridgeNetWorthTrend } from "@/lib/captain/bridge/family-wealth-scope-shared";
import { sparklineTrend } from "@/lib/captain/fleet/sparkline-shared";
import { DEFAULT_CAPTAIN_TIMEZONE } from "@/lib/captain/profile/timezone-shared";

/** Live series windows — 30d pulse, year-to-date, trailing year. */
export const BRIDGE_NET_WORTH_WINDOWS = ["30d", "ytd", "1y"] as const;
export type BridgeNetWorthWindow = (typeof BRIDGE_NET_WORTH_WINDOWS)[number];
export const BRIDGE_NET_WORTH_WINDOW_DEFAULT: BridgeNetWorthWindow = "30d";

export const BRIDGE_NET_WORTH_WINDOW_STORAGE_KEY =
  "captain.bridge.net-worth.window";
const BRIDGE_NET_WORTH_WINDOW_CHANGE_EVENT =
  "captain-bridge-net-worth-window-change";

export function parseBridgeNetWorthWindow(
  value: string | null | undefined,
): BridgeNetWorthWindow | null {
  if (value === "30d" || value === "ytd" || value === "1y") return value;
  return null;
}

export function readBridgeNetWorthWindow(): BridgeNetWorthWindow {
  if (typeof window === "undefined") return BRIDGE_NET_WORTH_WINDOW_DEFAULT;
  try {
    return (
      parseBridgeNetWorthWindow(
        window.localStorage.getItem(BRIDGE_NET_WORTH_WINDOW_STORAGE_KEY),
      ) ?? BRIDGE_NET_WORTH_WINDOW_DEFAULT
    );
  } catch {
    return BRIDGE_NET_WORTH_WINDOW_DEFAULT;
  }
}

export function subscribeBridgeNetWorthWindow(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_NET_WORTH_WINDOW_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_NET_WORTH_WINDOW_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeNetWorthWindow(
  windowId: BridgeNetWorthWindow,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BRIDGE_NET_WORTH_WINDOW_STORAGE_KEY, windowId);
    window.dispatchEvent(new Event(BRIDGE_NET_WORTH_WINDOW_CHANGE_EVENT));
  } catch {
    /* private mode / quota */
  }
}

/** Berlin civil date (YYYY-MM-DD) — same clock the AUM tape uses. */
export function bridgeNetWorthTodayYmd(
  timeZone: string = DEFAULT_CAPTAIN_TIMEZONE,
): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

export function bridgeNetWorthWindowStartDate(
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): string | null {
  if (windowId === "1y") return null;
  if (windowId === "ytd") {
    const year = todayYmd.slice(0, 4);
    return year.length === 4 ? `${year}-01-01` : null;
  }
  const parsed = new Date(`${todayYmd}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setDate(parsed.getDate() - 30);
  return parsed.toISOString().slice(0, 10);
}

function recomputeBridgeNetWorthTrend(
  values: number[],
  dates: string[],
  levels: number[] = values,
): BridgeNetWorthTrend {
  const plot = levels;
  return {
    trendValues: values,
    trendLevels: levels,
    trendDates: dates,
    // Glance chip follows plotted first→last euros, not the flow-adjusted tape.
    trendPct: computeFamilyWealthTrendPct(plot),
    trendDirection: sparklineTrend(plot),
  };
}

/** Slice a 1y tape to the visible window. Recomputes % and direction. */
export function sliceBridgeNetWorthTrend(
  trend: BridgeNetWorthTrend,
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): BridgeNetWorthTrend {
  const rawLevels = trend.trendLevels ?? trend.trendValues;
  const levels =
    rawLevels.length === trend.trendValues.length
      ? rawLevels
      : trend.trendValues;
  const start = bridgeNetWorthWindowStartDate(windowId, todayYmd);
  if (!start) {
    return recomputeBridgeNetWorthTrend(
      trend.trendValues,
      trend.trendDates,
      levels,
    );
  }
  let from = 0;
  for (let i = 0; i < trend.trendDates.length; i++) {
    if ((trend.trendDates[i] ?? "") >= start) {
      from = i;
      break;
    }
  }
  return recomputeBridgeNetWorthTrend(
    trend.trendValues.slice(from),
    trend.trendDates.slice(from),
    levels.slice(from),
  );
}

/**
 * Name the first marked day only when it lands well after the window’s
 * calendar start. A few days (New Year, a missing night) stay quiet.
 * 30 days already says “Since start” when the tape is short.
 */
export const BRIDGE_NET_WORTH_RECORD_START_GAP_DAYS = 7;

function bridgeNetWorthCalendarStart(
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): string | null {
  if (windowId === "30d") return null;
  if (windowId === "1y") {
    const parsed = new Date(`${todayYmd}T12:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return null;
    parsed.setUTCDate(parsed.getUTCDate() - 365);
    return parsed.toISOString().slice(0, 10);
  }
  return bridgeNetWorthWindowStartDate(windowId, todayYmd);
}

/** First plotted day, when the window name reaches further back than the record. */
export function bridgeNetWorthRecordStartDate(
  trend: BridgeNetWorthTrend,
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): string | null {
  const first = sliceBridgeNetWorthTrend(trend, windowId, todayYmd)
    .trendDates[0];
  const calendar = bridgeNetWorthCalendarStart(windowId, todayYmd);
  if (!first || !calendar || first <= calendar) return null;
  const earlier = Date.parse(`${calendar}T12:00:00Z`);
  const later = Date.parse(`${first}T12:00:00Z`);
  if (!Number.isFinite(earlier) || !Number.isFinite(later)) return null;
  const gap = Math.round((later - earlier) / 86_400_000);
  if (gap <= BRIDGE_NET_WORTH_RECORD_START_GAP_DAYS) return null;
  return first;
}

export function bridgeNetWorthWindowHasSeries(
  trend: BridgeNetWorthTrend,
  windowId: BridgeNetWorthWindow,
  todayYmd: string,
): boolean {
  return (
    sliceBridgeNetWorthTrend(trend, windowId, todayYmd).trendValues.length >= 2
  );
}

/** Identity of a sliced tape — same first/last/length means a no-op chip. */
export function bridgeNetWorthWindowSliceKey(
  trend: Pick<BridgeNetWorthTrend, "trendDates">,
): string {
  const dates = trend.trendDates;
  return `${dates[0] ?? ""}|${dates.at(-1) ?? ""}|${dates.length}`;
}

/**
 * Windows worth offering as chips. A longer range is omitted when it plots
 * the same dates as a shorter one (new books: 30D ≡ YTD ≡ 1Y).
 */
export function listBridgeNetWorthWindows(
  trend: BridgeNetWorthTrend,
  todayYmd: string,
): BridgeNetWorthWindow[] {
  const listed: BridgeNetWorthWindow[] = [];
  const seen = new Set<string>();
  for (const windowId of BRIDGE_NET_WORTH_WINDOWS) {
    if (!bridgeNetWorthWindowHasSeries(trend, windowId, todayYmd)) continue;
    const key = bridgeNetWorthWindowSliceKey(
      sliceBridgeNetWorthTrend(trend, windowId, todayYmd),
    );
    if (seen.has(key)) continue;
    seen.add(key);
    listed.push(windowId);
  }
  return listed;
}

export function resolveBridgeNetWorthWindow(
  trend: BridgeNetWorthTrend,
  requested: BridgeNetWorthWindow,
  todayYmd: string,
): BridgeNetWorthWindow {
  const available = listBridgeNetWorthWindows(trend, todayYmd);
  if (available.includes(requested)) return requested;
  if (available.includes(BRIDGE_NET_WORTH_WINDOW_DEFAULT)) {
    return BRIDGE_NET_WORTH_WINDOW_DEFAULT;
  }
  return available[0] ?? requested;
}
