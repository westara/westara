/** Client-safe Radar tab ids and URL parsing. */

export const RADAR_TAB_IDS = ["scan", "watchlist", "war-room"] as const;

export type RadarTabId = (typeof RADAR_TAB_IDS)[number];

export function isRadarTabId(
  value: string | null | undefined,
): value is RadarTabId {
  return value === "scan" || value === "watchlist" || value === "war-room";
}

export function parseRadarTab(
  raw: string | null | undefined,
  fallback: RadarTabId = "scan",
): RadarTabId {
  return isRadarTabId(raw) ? raw : fallback;
}

/** Column index for the Radar tab underline thumb (scan=0, watchlist=1, war-room=2). */
export function radarTabIndex(id: RadarTabId): number {
  const index = RADAR_TAB_IDS.indexOf(id);
  return index < 0 ? 0 : index;
}

/** Legacy /intelligence?tab=stock → Radar War Room */
export function intelligenceLegacyTabToRadar(
  raw: string | null | undefined,
): RadarTabId | null {
  if (raw === "stock" || raw === "war-room") return "war-room";
  return null;
}
