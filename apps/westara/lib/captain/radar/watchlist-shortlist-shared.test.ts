import { describe, expect, it } from "vitest";

import {
  buildWatchlistFleetMomentumMap,
  isInWatchlistShortlist,
  toggleWatchlistShortlist,
  WATCHLIST_SHORTLIST_MAX,
} from "@/lib/captain/radar/watchlist-shortlist-shared";

describe("toggleWatchlistShortlist", () => {
  it("adds and removes symbols", () => {
    const a = toggleWatchlistShortlist([], "aapl");
    expect(a).toEqual({ next: ["AAPL"], rejected: false });
    const b = toggleWatchlistShortlist(a.next, "MSFT");
    expect(b.next).toEqual(["AAPL", "MSFT"]);
    const c = toggleWatchlistShortlist(b.next, "aapl");
    expect(c.next).toEqual(["MSFT"]);
  });

  it("rejects beyond max", () => {
    const full = ["AAPL", "MSFT", "NVDA"];
    expect(full).toHaveLength(WATCHLIST_SHORTLIST_MAX);
    const result = toggleWatchlistShortlist(full, "SAP.DE");
    expect(result.rejected).toBe(true);
    expect(result.next).toEqual(full);
  });
});

describe("isInWatchlistShortlist", () => {
  it("matches case-insensitively", () => {
    expect(isInWatchlistShortlist(["AAPL"], "aapl")).toBe(true);
    expect(isInWatchlistShortlist(["AAPL"], "MSFT")).toBe(false);
  });
});

describe("buildWatchlistFleetMomentumMap", () => {
  it("indexes by upper symbol", () => {
    const map = buildWatchlistFleetMomentumMap([
      { symbol: "aapl", compositeScore: 72, signal: "strong" },
      { symbol: "MSFT", compositeScore: null, signal: "neutral" },
    ]);
    expect(map.AAPL).toEqual({ score: 72, signal: "strong" });
    expect(map.MSFT).toEqual({ score: null, signal: "neutral" });
  });
});
