/** "Hide for now" on the wallet card. Kept on this device, no money data. */

export const BRIDGE_CASH_CARD_HIDDEN_KEY = "captain.bridge.cash-card.hidden";

const HIDDEN_EVENT = "captain-bridge-cash-card-hidden";

/** Set after a change so a rejected localStorage write still applies. */
let memoryHidden: boolean | null = null;

export function readBridgeCashCardHidden(): boolean {
  if (memoryHidden != null) return memoryHidden;
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(BRIDGE_CASH_CARD_HIDDEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function writeBridgeCashCardHidden(hidden: boolean): void {
  if (typeof window === "undefined") return;
  memoryHidden = hidden;
  try {
    if (hidden) window.localStorage.setItem(BRIDGE_CASH_CARD_HIDDEN_KEY, "1");
    else window.localStorage.removeItem(BRIDGE_CASH_CARD_HIDDEN_KEY);
  } catch {
    // Private mode can reject storage. The in-memory flag still applies.
  }
  window.dispatchEvent(new Event(HIDDEN_EVENT));
}

export function subscribeBridgeCashCardHidden(
  onChange: () => void,
): () => void {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && event.key !== BRIDGE_CASH_CARD_HIDDEN_KEY) return;
    // Another tab changed it: its value wins over this tab's memory.
    memoryHidden = null;
    onChange();
  };
  window.addEventListener(HIDDEN_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(HIDDEN_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}
