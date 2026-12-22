/** Client-safe Übersicht amount mask. Session only — not a secret store. */

export const BRIDGE_WEALTH_AMOUNTS_HIDDEN_KEY = "captain-bridge-wealth-hidden";

const PRIVACY_EVENT = "captain-bridge-wealth-privacy";

/** Set after a toggle so a rejected sessionStorage write still hides. */
let memoryHidden: boolean | null = null;

export function readBridgeWealthAmountsHidden(): boolean {
  if (memoryHidden != null) return memoryHidden;
  if (typeof window === "undefined") return false;
  try {
    return sessionStorage.getItem(BRIDGE_WEALTH_AMOUNTS_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeBridgeWealthAmountsHidden(hidden: boolean): void {
  memoryHidden = hidden;
  try {
    sessionStorage.setItem(
      BRIDGE_WEALTH_AMOUNTS_HIDDEN_KEY,
      hidden ? "1" : "0",
    );
  } catch {
    // Private mode can reject storage. The in-memory flag still applies.
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PRIVACY_EVENT));
  }
}

export function subscribeBridgeWealthAmountsHidden(
  onChange: () => void,
): () => void {
  const handler = () => onChange();
  window.addEventListener(PRIVACY_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(PRIVACY_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
