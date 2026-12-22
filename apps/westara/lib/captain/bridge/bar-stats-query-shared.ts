/** React Query key for top-bar treasury stats. */

import type { QueryClient } from "@tanstack/react-query";

/** Prefix key — invalidate matches all locale variants. */
export const CAPTAIN_BAR_STATS_QUERY_KEY = ["captain", "bar-stats"] as const;

/** Include UI locale + base currency so AUM/day labels refresh on either change. */
export function captainBarStatsQueryKey(
  formatLocale: string,
  baseCurrency = "EUR",
) {
  return [...CAPTAIN_BAR_STATS_QUERY_KEY, formatLocale, baseCurrency] as const;
}

export function invalidateCaptainBarStats(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: CAPTAIN_BAR_STATS_QUERY_KEY });
}
