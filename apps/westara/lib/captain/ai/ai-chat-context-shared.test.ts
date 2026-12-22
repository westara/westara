import { describe, expect, it } from "vitest";

import {
  aiChatContextFromPathname,
  aiChatModeToInsightScope,
  aiInsightScopeToChatContext,
  resolveAiChatContextFromExplain,
  resolveRecapInsightsRequest,
} from "@/lib/captain/ai/ai-chat-context-shared";

describe("ai-chat-context-shared", () => {
  it("maps chat modes to insight scopes for monthly insights", () => {
    expect(aiChatModeToInsightScope("budget")).toBe("budget");
    expect(aiChatModeToInsightScope("contracts")).toBe("budget");
    expect(aiChatModeToInsightScope("equities")).toBe("fleet");
    expect(aiChatModeToInsightScope("bridge")).toBe("bridge");
    const recap = resolveRecapInsightsRequest({
      mode: "budget",
      year: 2026,
      month: 4,
    });
    expect(recap).toEqual({ scope: "budget", year: 2026, month: 4 });
  });

  it("maps insight scopes to chat modes", () => {
    expect(aiInsightScopeToChatContext("fleet", 2026, 7)).toEqual({
      mode: "equities",
      year: 2026,
      month: 7,
    });
    expect(aiInsightScopeToChatContext("budget", 2026, 7)).toEqual({
      mode: "budget",
      year: 2026,
      month: 7,
    });
    expect(aiInsightScopeToChatContext("bridge")).toEqual({ mode: "bridge" });
  });

  it("maps header chrome to the page, not a phantom position", () => {
    expect(aiChatContextFromPathname("/bridge")).toEqual({ mode: "bridge" });
    expect(aiChatContextFromPathname("/budget/contracts")).toEqual({
      mode: "contracts",
    });
    expect(aiChatContextFromPathname("/budget/spend?year=2026")).toEqual({
      mode: "budget",
      year: 2026,
    });
    expect(aiChatContextFromPathname("/budget", "?year=2026&month=8")).toEqual({
      mode: "budget",
      year: 2026,
      month: 8,
    });
    expect(
      aiChatContextFromPathname("/budget/spend", "?year=2026&month=all"),
    ).toEqual({
      mode: "budget",
      year: 2026,
    });
    expect(aiChatContextFromPathname("/fleet?view=equities")).toEqual({
      mode: "equities",
    });
    expect(aiChatContextFromPathname("/accounts")).toEqual({
      mode: "household",
    });
    expect(aiChatContextFromPathname("/help")).toEqual({ mode: "bridge" });
  });

  it("maps explain topics to focused chat modes", () => {
    expect(
      resolveAiChatContextFromExplain({
        topic: "ready-to-assign",
        available: 100,
        cashOnHand: 200,
      }),
    ).toEqual({ mode: "household" });

    expect(
      resolveAiChatContextFromExplain({
        topic: "forecast-drift",
        line: "Ahead of plan",
        netVariance: 50,
        expensePlanned: 1000,
      }),
    ).toEqual({ mode: "budget" });

    expect(
      resolveAiChatContextFromExplain({
        topic: "total-aum",
        totalAum: 1_000_000,
      }),
    ).toEqual({ mode: "bridge" });

    expect(
      resolveAiChatContextFromExplain({
        topic: "month-wealth-change",
        monthDelta: 100,
        investmentPnl: 40,
        income: 80,
        expense: 20,
        residual: 0,
        residualKind: "none",
        investmentDrivers: [],
        netWorth: 10_000,
        year: 2026,
        month: 8,
      }),
    ).toEqual({ mode: "bridge" });
  });
});
