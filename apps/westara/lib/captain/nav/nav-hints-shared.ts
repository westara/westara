/** Plain-language sidebar hints — first week after onboarding. */

const NAV_HINT_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export const CAPTAIN_NAV_HINTS_DISMISSED_KEY = "captain.nav.hints.dismissed";

export const CAPTAIN_NAV_HINTS_CHANGE_EVENT = "captain-nav-hints-change";

export function navHintPathFromHref(href: string): string {
  return href.split("?")[0] ?? href;
}

const ILLIQUID_NAV_HINT_KEY = "/accounts?view=illiquid";

/** Sachwerte shares the accounts path. Its hint is the view, not the accounts line. */
function navHintLookupKey(href: string): string {
  const path = navHintPathFromHref(href);
  const query = href.split("?")[1] ?? "";
  if (
    path === "/accounts" &&
    new URLSearchParams(query).get("view") === "illiquid"
  ) {
    return ILLIQUID_NAV_HINT_KEY;
  }
  return path;
}

export function lookupNavHint(
  hints: Record<string, string>,
  href: string,
): string | undefined {
  return hints[navHintLookupKey(href)];
}

export function isRecentForNavHints(
  completedAt: string | null | undefined,
  withinMs = NAV_HINT_WINDOW_MS,
): boolean {
  if (!completedAt) return false;
  const at = new Date(completedAt).getTime();
  if (Number.isNaN(at)) return false;
  const elapsed = Date.now() - at;
  return elapsed >= 0 && elapsed < withinMs;
}

export function shouldShowNavHints(
  completedAt: string | null | undefined,
): boolean {
  return sidebarNavHintsVisible({
    completedAt,
    dismissed: readNavHintsDismissed(),
  });
}

/**
 * Descriptions under sidebar items. A demo household stays quiet.
 * Everyone else keeps the first-week window minus dismiss.
 */
export function sidebarNavHintsVisible(input: {
  completedAt: string | null | undefined;
  dismissed: boolean;
  demoHousehold?: boolean;
}): boolean {
  if (input.demoHousehold) return false;
  return isRecentForNavHints(input.completedAt) && !input.dismissed;
}

export function navHintForHref(
  href: string,
  hints: Record<string, string>,
): string | undefined {
  return lookupNavHint(hints, href);
}

export function readNavHintsDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(CAPTAIN_NAV_HINTS_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissNavHints(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CAPTAIN_NAV_HINTS_DISMISSED_KEY, "1");
    window.dispatchEvent(new Event(CAPTAIN_NAV_HINTS_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

export function subscribeNavHints(onChange: () => void): () => void {
  const handler = () => onChange();
  window.addEventListener(CAPTAIN_NAV_HINTS_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(CAPTAIN_NAV_HINTS_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}
