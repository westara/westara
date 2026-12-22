export const CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY =
  "captains_portfolio_sidebar_collapsed";

export const CAPTAIN_SIDEBAR_MIN_VIEWPORT = 768;
export const CAPTAIN_SIDEBAR_COMFORT_VIEWPORT = 1024;

export function isCaptainSidebarViewport(width: number): boolean {
  return width >= CAPTAIN_SIDEBAR_MIN_VIEWPORT;
}

export function isCompactCaptainSidebarViewport(width: number): boolean {
  return (
    width >= CAPTAIN_SIDEBAR_MIN_VIEWPORT &&
    width < CAPTAIN_SIDEBAR_COMFORT_VIEWPORT
  );
}

export function readCaptainSidebarCollapsedPreference(): boolean | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(
      CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
    );
    if (raw === "1") return true;
    if (raw === "0") return false;
  } catch {
    return null;
  }
  return null;
}

export function writeCaptainSidebarCollapsedPreference(
  collapsed: boolean,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      CAPTAIN_SIDEBAR_COLLAPSED_STORAGE_KEY,
      collapsed ? "1" : "0",
    );
  } catch {
    /* private mode */
  }
}

export function resolveCaptainSidebarCollapsed(args: {
  viewportWidth: number;
  storedPreference: boolean | null;
}): boolean {
  if (!isCaptainSidebarViewport(args.viewportWidth)) return false;
  if (args.storedPreference !== null) return args.storedPreference;
  return isCompactCaptainSidebarViewport(args.viewportWidth);
}
