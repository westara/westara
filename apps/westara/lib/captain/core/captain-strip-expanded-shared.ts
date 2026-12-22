/** Session-persisted expand/collapse for captain summary strips and filter panels. */

export const CAPTAIN_STRIP_EXPANDED_EVENT = "captain-strip-expanded";

export function subscribeCaptainStripExpanded(onStoreChange: () => void) {
  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(CAPTAIN_STRIP_EXPANDED_EVENT, handler);
  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(CAPTAIN_STRIP_EXPANDED_EVENT, handler);
  };
}

export function notifyCaptainStripExpandedChange() {
  window.dispatchEvent(new Event(CAPTAIN_STRIP_EXPANDED_EVENT));
}

export function readCaptainStripExpandedOrNull(
  storageKey: string,
): boolean | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const value = sessionStorage.getItem(storageKey);
    if (value === "1") return true;
    if (value === "0") return false;
  } catch {
    return null;
  }
  return null;
}

export function readCaptainStripExpanded(
  storageKey: string,
  defaultExpanded = false,
): boolean {
  return readCaptainStripExpandedOrNull(storageKey) ?? defaultExpanded;
}

export function writeCaptainStripExpanded(
  storageKey: string,
  expanded: boolean,
): void {
  try {
    sessionStorage.setItem(storageKey, expanded ? "1" : "0");
    notifyCaptainStripExpandedChange();
  } catch {
    // Private browsing or storage quota — ignore.
  }
}
