/** Client-safe Bridge family snapshot card preference (compact after first use). */

export const BRIDGE_SNAPSHOT_CARD_COMPACT_KEY =
  "captain.bridge.snapshot-card.compact";

export function readBridgeSnapshotCardCompact(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(BRIDGE_SNAPSHOT_CARD_COMPACT_KEY) === "1"
    );
  } catch {
    return false;
  }
}

export function writeBridgeSnapshotCardCompact(compact: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (compact) {
      window.localStorage.setItem(BRIDGE_SNAPSHOT_CARD_COMPACT_KEY, "1");
    } else {
      window.localStorage.removeItem(BRIDGE_SNAPSHOT_CARD_COMPACT_KEY);
    }
  } catch {
    // Private mode / quota
  }
}
