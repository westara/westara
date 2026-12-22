/** Client-safe fetch helpers for radar watchlist rows. */

import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";

export function warnWatchlistRefreshFailure(error: unknown): void {
  if (process.env.NODE_ENV === "production") return;
  console.warn("[watchlist-refresh]", { error });
}

export async function fetchWatchlistClient(): Promise<WatchlistRow[]> {
  const res = await fetch("/api/watchlist", { cache: "no-store" });
  const data = (await res.json().catch(() => null)) as {
    rows?: WatchlistRow[];
    error?: string;
  } | null;
  if (!res.ok || !data?.rows) {
    throw new Error(data?.error ?? "Could not load watchlist.");
  }
  return data.rows;
}
