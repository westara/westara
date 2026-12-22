/** Client-safe PWA constants — no server-only imports */

export const PWA_BRIDGE_SNAPSHOT_KEY = "captain:pwa:bridge-snapshot";
export const PWA_SW_PATH = "/sw.js";

/** Page → waiting worker. Must match `public/sw.js` message handler. */
export const PWA_SW_SKIP_WAITING_TYPE = "SKIP_WAITING";

export type PwaBridgeSnapshot = {
  aumLabel: string;
  dayChangeLabel: string;
  dayChangePctLabel: string;
  dayChangeDirection: "up" | "down" | "flat";
  btcDominanceLabel: string;
  lastUpdated: string;
  savedAt: string;
};

export function readBridgeSnapshot(): PwaBridgeSnapshot | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PWA_BRIDGE_SNAPSHOT_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PwaBridgeSnapshot;
  } catch {
    return null;
  }
}

export function writeBridgeSnapshot(
  snapshot: Omit<PwaBridgeSnapshot, "savedAt">,
): void {
  if (typeof window === "undefined") return;
  const payload: PwaBridgeSnapshot = {
    ...snapshot,
    savedAt: new Date().toISOString(),
  };
  localStorage.setItem(PWA_BRIDGE_SNAPSHOT_KEY, JSON.stringify(payload));
}
