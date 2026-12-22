import { describe, expect, it } from "vitest";

import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  watchlistScanKind,
  watchlistVerdictTone,
} from "@/lib/captain/radar/watchlist-scan-kind-shared";

const base = (
  over: Partial<StockIntelligenceResult>,
): StockIntelligenceResult => ({
  symbol: "AAPL",
  verdict: "hold",
  confidencePct: 50,
  headline: "h",
  summaryMarkdown: "s",
  keyReasons: ["a", "b"],
  risks: ["r"],
  riskRewardRatio: "1:1",
  suggestedPositionPct: 2,
  sentimentScore: 0,
  crowdPsychology: "c",
  momentumSummary: "m",
  macroOverlay: "o",
  simulateTradeType: "hold",
  modelId: "grok",
  source: "grok",
  ...over,
});

describe("watchlistScanKind", () => {
  it("detects pulse vs deep", () => {
    expect(watchlistScanKind(base({ modelId: "local-pulse" }))).toBe("pulse");
    expect(watchlistScanKind(base({ riskRewardRatio: "n/a (pulse)" }))).toBe(
      "pulse",
    );
    expect(watchlistScanKind(base({}))).toBe("deep");
    expect(watchlistScanKind(null)).toBeNull();
  });
});

describe("watchlistVerdictTone", () => {
  it("maps verdicts", () => {
    expect(watchlistVerdictTone("buy")).toBe("positive");
    expect(watchlistVerdictTone("sell")).toBe("negative");
    expect(watchlistVerdictTone("hold")).toBe("neutral");
    expect(watchlistVerdictTone(null)).toBe("neutral");
  });
});
