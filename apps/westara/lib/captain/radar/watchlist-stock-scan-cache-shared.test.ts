import { afterEach, describe, expect, it, vi } from "vitest";

import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  clearWatchlistStockScanCache,
  isWatchlistStockScanFresh,
  listFreshWatchlistStockScanTimestamps,
  readWatchlistStockScanCache,
  writeWatchlistStockScanCache,
} from "@/lib/captain/radar/watchlist-stock-scan-cache-shared";

const sampleResult = (symbol = "AAPL"): StockIntelligenceResult => ({
  symbol,
  verdict: "hold",
  confidencePct: 62,
  headline: "Steady tape",
  summaryMarkdown: "Summary",
  keyReasons: ["Reason one", "Reason two"],
  risks: ["Risk one"],
  riskRewardRatio: "1:1.5",
  suggestedPositionPct: 4,
  sentimentScore: 10,
  crowdPsychology: "Quiet interest",
  momentumSummary: "Range-bound",
  macroOverlay: "Neutral",
  simulateTradeType: "hold",
  modelId: "local",
  source: "local",
});

describe("watchlist stock scan cache", () => {
  afterEach(() => {
    clearWatchlistStockScanCache();
    vi.useRealTimers();
  });

  it("writes and reads a fresh entry by symbol", () => {
    writeWatchlistStockScanCache(
      sampleResult("nvda"),
      "2026-07-06T12:00:00.000Z",
    );
    const entry = readWatchlistStockScanCache(
      "NVDA",
      Date.parse("2026-07-06T12:30:00.000Z"),
    );
    expect(entry?.result.symbol).toBe("NVDA");
    expect(entry?.scannedAt).toBe("2026-07-06T12:00:00.000Z");
  });

  it("expires entries past TTL", () => {
    const entry = writeWatchlistStockScanCache(
      sampleResult("SAP.DE"),
      "2026-07-06T10:00:00.000Z",
    );
    expect(
      isWatchlistStockScanFresh(
        entry,
        Date.parse("2026-07-06T12:00:00.000Z"),
        60 * 60 * 1000,
      ),
    ).toBe(false);
    expect(
      readWatchlistStockScanCache(
        "SAP.DE",
        Date.parse("2026-07-06T12:00:00.000Z"),
      ),
    ).toBeNull();
  });

  it("lists only fresh timestamps", () => {
    writeWatchlistStockScanCache(
      sampleResult("AAPL"),
      "2026-07-06T12:00:00.000Z",
    );
    writeWatchlistStockScanCache(
      sampleResult("MSFT"),
      "2026-07-06T10:00:00.000Z",
    );
    const map = listFreshWatchlistStockScanTimestamps(
      Date.parse("2026-07-06T12:30:00.000Z"),
      60 * 60 * 1000,
    );
    expect(map.AAPL).toBe("2026-07-06T12:00:00.000Z");
    expect(map.MSFT).toBeUndefined();
  });

  it("clears a single symbol", () => {
    writeWatchlistStockScanCache(sampleResult("AAPL"));
    writeWatchlistStockScanCache(sampleResult("MSFT"));
    clearWatchlistStockScanCache("aapl");
    expect(readWatchlistStockScanCache("AAPL")).toBeNull();
    expect(readWatchlistStockScanCache("MSFT")).not.toBeNull();
  });
});
