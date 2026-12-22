import { describe, expect, it } from "vitest";

import {
  buildIntelligencePdf,
  type IntelligencePdfInput,
} from "@/lib/captain/ai/ai-intelligence-pdf-export";
import type {
  BudgetIntelligenceResult,
  StockIntelligenceResult,
} from "@/lib/captain/ai/ai-intelligence-shared";

const budget: BudgetIntelligenceResult = {
  headline: "March looks tight",
  summaryMarkdown: "Groceries ran hot.\n\n**Cut** streaming.",
  insights: [],
  categoryChart: [],
  trendChart: [],
  scenarios: [],
  recommendations: ["Trim dining out 10%", "Raise groceries envelope"],
  modelId: "test",
  source: "local",
};

const stock: StockIntelligenceResult = {
  symbol: "AAPL",
  verdict: "hold",
  confidencePct: 62,
  headline: "Steady but pricey",
  summaryMarkdown: "Momentum cooling.",
  keyReasons: ["Balance sheet solid", "Valuation elevated"],
  risks: ["Multiple compression"],
  riskRewardRatio: "1.2",
  suggestedPositionPct: 4,
  sentimentScore: 12,
  crowdPsychology: "Mixed",
  momentumSummary: "Flat",
  macroOverlay: "Rates sticky",
  simulateTradeType: "hold",
  modelId: "test",
  source: "local",
};

describe("buildIntelligencePdf", () => {
  it("builds a budget intelligence PDF", async () => {
    const input: IntelligencePdfInput = {
      kind: "budget",
      captainName: "Captain",
      budget,
      locale: "en",
    };
    const result = await buildIntelligencePdf(input);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.meta.kind).toBe("intelligence");
    expect(result.build.filename).toMatch(/^captain-intelligence-budget-/);
    expect(result.build.byteLength).toBeGreaterThan(2_000);
    const header = new Uint8Array(
      await result.build.blob.slice(0, 5).arrayBuffer(),
    );
    expect(String.fromCharCode(...header)).toBe("%PDF-");
  });

  it("builds a stock intelligence PDF", async () => {
    const result = await buildIntelligencePdf({
      kind: "stock",
      captainName: "Captain",
      stocks: [stock],
      locale: "de",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.meta.kind).toBe("intelligence");
    expect(result.build.filename).toMatch(/^captain-intelligence-stock-/);
  });

  it("returns empty_rows when content missing", async () => {
    const result = await buildIntelligencePdf({
      kind: "stock",
      captainName: "Captain",
      stocks: [],
      locale: "en",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.code).toBe("empty_rows");
  });
});
