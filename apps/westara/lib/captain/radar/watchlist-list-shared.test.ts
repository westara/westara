import { describe, expect, it } from "vitest";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  applyScanResultsToWatchlistRows,
  filterWatchlistRows,
  pickWatchlistBatchSymbols,
  presentWatchlistRows,
  selectVisibleForShortlist,
  sortWatchlistRows,
  watchlistFilterCounts,
  watchlistScanAge,
} from "@/lib/captain/radar/watchlist-list-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";

const NOW = Date.parse("2026-07-16T12:00:00.000Z");

function row(over: Partial<WatchlistRow> & { symbol: string }): WatchlistRow {
  return {
    id: over.id ?? over.symbol,
    symbol: over.symbol,
    assetClass: over.assetClass ?? "us_equity",
    notes: over.notes ?? null,
    createdAt: over.createdAt ?? "2026-01-01T00:00:00.000Z",
    momentumScore: over.momentumScore ?? null,
    momentumSignal: over.momentumSignal ?? null,
    lastDeepScanAt: over.lastDeepScanAt ?? null,
    lastVerdict: over.lastVerdict ?? null,
    lastHeadline: over.lastHeadline ?? null,
    lastScanResult: over.lastScanResult ?? null,
  };
}

describe("watchlistScanAge", () => {
  it("classifies none / fresh / aging / stale", () => {
    expect(watchlistScanAge(null, NOW)).toBe("none");
    expect(watchlistScanAge("2026-07-16T10:00:00.000Z", NOW)).toBe("fresh");
    expect(watchlistScanAge("2026-07-14T12:00:00.000Z", NOW)).toBe("aging");
    expect(watchlistScanAge("2026-07-01T12:00:00.000Z", NOW)).toBe("stale");
  });
});

describe("filter + sort watchlist", () => {
  const rows = [
    row({
      symbol: "MSFT",
      momentumScore: 40,
      momentumSignal: "neutral",
      lastDeepScanAt: "2026-07-01T12:00:00.000Z",
    }),
    row({
      symbol: "AAPL",
      momentumScore: 80,
      momentumSignal: "strong",
      lastDeepScanAt: "2026-07-16T11:00:00.000Z",
    }),
    row({ symbol: "NVDA", momentumScore: null, lastDeepScanAt: null }),
  ];

  it("filters unscanned and strong momentum", () => {
    expect(
      filterWatchlistRows(rows, "unscanned", NOW).map((r) => r.symbol),
    ).toEqual(["NVDA"]);
    expect(
      filterWatchlistRows(rows, "strong_mom", NOW).map((r) => r.symbol),
    ).toEqual(["AAPL"]);
    expect(
      filterWatchlistRows(rows, "stale", NOW).map((r) => r.symbol),
    ).toEqual(["MSFT"]);
  });

  it("sorts by momentum and scan age", () => {
    expect(sortWatchlistRows(rows, "momentum").map((r) => r.symbol)).toEqual([
      "AAPL",
      "MSFT",
      "NVDA",
    ]);
    expect(sortWatchlistRows(rows, "scan_age").map((r) => r.symbol)).toEqual([
      "NVDA",
      "MSFT",
      "AAPL",
    ]);
  });

  it("presents filter+sort and counts", () => {
    expect(
      presentWatchlistRows(rows, {
        filter: "all",
        sort: "symbol",
        now: NOW,
      }).map((r) => r.symbol),
    ).toEqual(["AAPL", "MSFT", "NVDA"]);
    expect(watchlistFilterCounts(rows, NOW)).toEqual({
      all: 3,
      unscanned: 1,
      stale: 1,
      strong_mom: 1,
    });
  });

  it("picks batch targets and selects visible shortlist", () => {
    expect(
      pickWatchlistBatchSymbols(rows, { filter: "unscanned", now: NOW }),
    ).toEqual(["NVDA"]);
    expect(
      pickWatchlistBatchSymbols(rows, { filter: "stale", max: 3, now: NOW }),
    ).toEqual(["MSFT"]);
    expect(selectVisibleForShortlist(rows, 2)).toEqual(["MSFT", "AAPL"]);
  });

  it("caps batch pulse at shortlist max (3) by scan age", () => {
    const many = [
      row({ symbol: "AAA", lastDeepScanAt: null }),
      row({ symbol: "BBB", lastDeepScanAt: null }),
      row({ symbol: "CCC", lastDeepScanAt: null }),
      row({ symbol: "DDD", lastDeepScanAt: null }),
      row({
        symbol: "EEE",
        lastDeepScanAt: "2026-07-01T12:00:00.000Z",
      }),
    ];
    expect(
      pickWatchlistBatchSymbols(many, { filter: "unscanned", now: NOW }),
    ).toEqual(["AAA", "BBB", "CCC"]);
    expect(
      pickWatchlistBatchSymbols(many, { filter: "stale", now: NOW }),
    ).toEqual(["EEE"]);
    expect(selectVisibleForShortlist(many)).toEqual(["AAA", "BBB", "CCC"]);
  });
});

describe("applyScanResultsToWatchlistRows", () => {
  it("merges verdict, headline, and scan age for matching symbols", () => {
    const rows = [
      row({ symbol: "NVDA", lastDeepScanAt: null }),
      row({ symbol: "AAPL", lastDeepScanAt: null, lastVerdict: null }),
    ];
    const result = {
      symbol: "NVDA",
      verdict: "buy",
      confidencePct: 70,
      headline: "Pulse: constructive",
      summaryMarkdown: "…",
      keyReasons: [],
      risks: [],
      riskRewardRatio: "n/a",
      suggestedPositionPct: 0,
      sentimentScore: 0.5,
      crowdPsychology: "calm",
      momentumSummary: "up",
      macroOverlay: "neutral",
      simulateTradeType: "hold",
      modelId: "local-pulse",
      source: "local",
    } satisfies StockIntelligenceResult;
    const scannedAt = "2026-07-16T12:00:00.000Z";
    const next = applyScanResultsToWatchlistRows(rows, [result], scannedAt);
    expect(next[0]).toMatchObject({
      symbol: "NVDA",
      lastDeepScanAt: scannedAt,
      lastVerdict: "buy",
      lastHeadline: "Pulse: constructive",
    });
    expect(next[0]?.lastScanResult?.modelId).toBe("local-pulse");
    expect(next[1]?.lastDeepScanAt).toBeNull();
    expect(watchlistFilterCounts(next, NOW)).toMatchObject({
      unscanned: 1,
      all: 2,
    });
  });
});
