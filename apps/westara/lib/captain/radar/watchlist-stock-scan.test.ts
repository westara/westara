import { describe, expect, it } from "vitest";

import { parseStoredStockIntelligenceResult } from "@/lib/captain/radar/watchlist-stock-scan";

describe("parseStoredStockIntelligenceResult", () => {
  it("accepts a well-formed result", () => {
    const parsed = parseStoredStockIntelligenceResult(
      {
        symbol: "aapl",
        verdict: "hold",
        confidencePct: 55,
        headline: "Steady",
        summaryMarkdown: "Body",
        keyReasons: ["a", "b"],
        risks: ["r"],
        riskRewardRatio: "1:1",
        suggestedPositionPct: 3,
        sentimentScore: 0,
        crowdPsychology: "Quiet",
        momentumSummary: "Flat",
        macroOverlay: "Neutral",
        simulateTradeType: "hold",
        modelId: "local",
        source: "local",
      },
      "AAPL",
    );
    expect(parsed?.symbol).toBe("AAPL");
    expect(parsed?.verdict).toBe("hold");
    expect(parsed?.keyReasons).toEqual(["a", "b"]);
  });

  it("rejects invalid verdict", () => {
    expect(
      parseStoredStockIntelligenceResult(
        { verdict: "yolo", headline: "x", summaryMarkdown: "y" },
        "AAPL",
      ),
    ).toBeNull();
  });
});
