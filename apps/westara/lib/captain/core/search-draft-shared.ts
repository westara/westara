/**
 * Search draft vs the query that drives results.
 * The field paints every letter. Results, network, and the URL follow `source`.
 */

/** Trailing wait before a remote query or a shareable URL updates. */
export const CAPTAIN_SEARCH_REMOTE_DELAY_MS = 280;

/** Quiet hint waits out a fast local filter so the chrome does not flash. */
export const CAPTAIN_SEARCH_PENDING_HINT_MS = 150;

/**
 * Value results follow. Frozen for the whole IME composition so a partial
 * syllable never starts a lookup.
 */
export function captainSearchSource(
  draft: string,
  composing: boolean,
  frozen: string | null,
): string {
  if (composing) return frozen ?? draft;
  return draft;
}

/**
 * Next history entry for a client-owned search param.
 * Returns null when the visible URL would not change.
 * Preserves pathname and hash. Caller passes `history.state` through.
 */
export function replaceShallowLocationSearch(
  href: string,
  mutate: (params: URLSearchParams) => void,
): string | null {
  const url = new URL(href, "https://westara.local");
  const current = `${url.pathname}${url.search}${url.hash}`;
  mutate(url.searchParams);
  const qs = url.searchParams.toString();
  const next = `${url.pathname}${qs ? `?${qs}` : ""}${url.hash}`;
  if (next === current) return null;
  return next;
}

/** Write the current page query without a server navigation. */
export function commitShallowSearch(
  mutate: (params: URLSearchParams) => void,
): void {
  if (typeof window === "undefined") return;
  const next = replaceShallowLocationSearch(window.location.href, mutate);
  if (!next) return;
  window.history.replaceState(window.history.state, "", next);
}
