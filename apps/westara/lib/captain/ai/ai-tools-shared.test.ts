import { describe, expect, it } from "vitest";
import {
  AI_READ_TOOL_CATALOG,
  AI_READ_TOOL_NAMES,
  refuseUnimplementedTool,
  runExplainKpiTool,
} from "@/lib/captain/ai/ai-tools-shared";
import { buildExplainKpiBlock } from "@/lib/captain/ai/explain-kpi-shared";

const monthWealth = {
  topic: "month-wealth-change" as const,
  monthDelta: 1840,
  investmentPnl: 1120,
  income: 1400,
  expense: 680,
  residual: 0,
  residualKind: "none" as const,
  investmentDrivers: ["ETF"],
  netWorth: 44_200,
  year: 2026,
  month: 8,
};

describe("read tool catalog", () => {
  it("lists the locked Phase A names as implemented", () => {
    expect([...AI_READ_TOOL_NAMES]).toEqual([
      "explain_kpi",
      "query_actuals",
      "query_budget_variance",
      "query_holdings",
      "query_logbook",
      "query_cash",
      "query_rules",
      "query_cfo_pack",
    ]);
    for (const name of AI_READ_TOOL_NAMES) {
      expect(AI_READ_TOOL_CATALOG[name].implemented).toBe(true);
      expect(AI_READ_TOOL_CATALOG[name].creditWeight).toBe(1);
    }
  });
});

describe("explain_kpi", () => {
  it("returns the same parts and citations as the A2 Explain block", () => {
    const block = buildExplainKpiBlock(monthWealth);
    const result = runExplainKpiTool(monthWealth);
    expect(result.ok).toBe(true);
    if (!result.ok || result.tool !== "explain_kpi") return;
    expect(result.output.label).toBe("month-wealth-change");
    expect(result.output.value).toBe(block.value);
    expect(result.output.formula).toBe("investment + income − expense");
    expect(result.output.parts).toEqual(block.parts);
    expect(result.output.citations).toEqual(block.citations);
  });

  it("refuses invalid input", () => {
    const result = runExplainKpiTool({ topic: "month-wealth-change" });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.code).toBe("invalid_input");
  });
});

describe("refuse helpers", () => {
  it("refuses with a machine code only", () => {
    const result = refuseUnimplementedTool("query_actuals");
    expect(result.ok).toBe(false);
    expect(result.code).toBe("not_implemented");
    expect(result).not.toHaveProperty("message");
  });
});
