import { describe, expect, it } from "vitest";
import {
  needsWatchlistPulse,
  planWatchlistPulseCronBatches,
  type WatchlistPulseCandidate,
} from "@/lib/captain/radar/watchlist-pulse-cron-shared";

const NOW = Date.parse("2026-07-16T12:00:00.000Z");

function c(
  over: Partial<WatchlistPulseCandidate> & {
    userId: string;
    symbol: string;
  },
): WatchlistPulseCandidate {
  return {
    userId: over.userId,
    symbol: over.symbol,
    scannedAt: over.scannedAt ?? null,
  };
}

describe("needsWatchlistPulse", () => {
  it("includes never scanned and stale, excludes fresh/aging", () => {
    expect(needsWatchlistPulse(null, NOW)).toBe(true);
    expect(needsWatchlistPulse("2026-07-01T12:00:00.000Z", NOW)).toBe(true);
    expect(needsWatchlistPulse("2026-07-16T10:00:00.000Z", NOW)).toBe(false);
    expect(needsWatchlistPulse("2026-07-14T12:00:00.000Z", NOW)).toBe(false);
  });
});

describe("planWatchlistPulseCronBatches", () => {
  it("prioritizes unscanned, caps per user and total symbols", () => {
    const candidates = [
      c({ userId: "u2", symbol: "ZZZ", scannedAt: null }),
      c({ userId: "u1", symbol: "AAA", scannedAt: null }),
      c({ userId: "u1", symbol: "BBB", scannedAt: null }),
      c({ userId: "u1", symbol: "CCC", scannedAt: null }),
      c({ userId: "u1", symbol: "DDD", scannedAt: null }),
      c({
        userId: "u1",
        symbol: "EEE",
        scannedAt: "2026-07-16T11:00:00.000Z",
      }),
      c({
        userId: "u2",
        symbol: "OLD",
        scannedAt: "2026-07-01T12:00:00.000Z",
      }),
    ];

    const batches = planWatchlistPulseCronBatches(candidates, {
      maxPerUser: 3,
      maxUsers: 10,
      maxSymbols: 50,
      now: NOW,
    });

    expect(batches).toEqual([
      { userId: "u1", symbols: ["AAA", "BBB", "CCC"] },
      { userId: "u2", symbols: ["ZZZ", "OLD"] },
    ]);
  });

  it("respects maxUsers and maxSymbols", () => {
    const candidates = [
      c({ userId: "u1", symbol: "A", scannedAt: null }),
      c({ userId: "u2", symbol: "B", scannedAt: null }),
      c({ userId: "u3", symbol: "C", scannedAt: null }),
    ];
    expect(
      planWatchlistPulseCronBatches(candidates, {
        maxUsers: 2,
        maxSymbols: 50,
        now: NOW,
      }),
    ).toHaveLength(2);

    expect(
      planWatchlistPulseCronBatches(candidates, {
        maxUsers: 10,
        maxSymbols: 1,
        now: NOW,
      }),
    ).toEqual([{ userId: "u1", symbols: ["A"] }]);
  });
});
