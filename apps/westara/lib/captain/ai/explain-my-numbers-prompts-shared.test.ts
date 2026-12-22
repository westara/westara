import { describe, expect, it } from "vitest";

import { buildExplainMyNumbersPrompt } from "@/lib/captain/ai/explain-my-numbers-prompts-shared";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("explain-my-numbers-prompts-shared", () => {
  it("builds ready-to-assign prompt with values", () => {
    const prompt = buildExplainMyNumbersPrompt(
      {
        topic: "ready-to-assign",
        available: 1200,
        cashOnHand: 5000,
        assigned: 3800,
        periodLabel: "July 2026",
      },
      undefined,
      formatLocaleForUiLocale("de"),
    );
    expect(prompt).toMatch(/Ready to assign/i);
    expect(prompt).toMatch(/1\.200/);
    expect(prompt).toMatch(/July 2026/);
  });

  it("builds reconcile status prompt for needs review", () => {
    const prompt = buildExplainMyNumbersPrompt({
      topic: "reconcile-status",
      status: {
        state: "needs_review",
        unclearedCount: 2,
        matchPairCount: 1,
      },
      periodLabel: "July 2026",
    });
    expect(prompt).toMatch(/1 possible duplicate/i);
    expect(prompt).toMatch(/1 possible match/i);
  });

  it("builds forecast drift prompt with variance", () => {
    const prompt = buildExplainMyNumbersPrompt({
      topic: "forecast-drift",
      line: "180 € ahead of plan this month",
      netVariance: 180,
      expensePlanned: 2400,
      periodLabel: "July 2026",
    });
    expect(prompt).toMatch(/ahead of plan/i);
    expect(prompt).toMatch(/180/);
  });

  it("builds month wealth change prompt with the identity parts", () => {
    const prompt = buildExplainMyNumbersPrompt(
      {
        topic: "month-wealth-change",
        monthDelta: 1840,
        investmentPnl: 1120,
        income: 1400,
        expense: 680,
        residual: 0,
        residualKind: "none",
        investmentDrivers: ["ETF"],
        netWorth: 44_200,
        year: 2026,
        month: 8,
      },
      undefined,
      formatLocaleForUiLocale("de"),
    );
    expect(prompt).toMatch(/2026-08/);
    expect(prompt).toMatch(/1\.840/);
    expect(prompt).toMatch(/ETF/);
  });

  it("names holdings catch-up, snapshots, and lot citations", () => {
    const prompt = buildExplainMyNumbersPrompt(
      {
        topic: "month-wealth-change",
        monthDelta: 79_650,
        investmentPnl: 4_380,
        income: 7_600,
        expense: 5_720,
        residual: 16_596,
        residualKind: "new_lots",
        coverage: 60_000,
        coverageFrom: "2026-06-30",
        coverageTo: "2026-07-01",
        residualLots: ["QCOM · 2026-07-17 · buy"],
        snapshotStart: "2026-06-30 · 220000",
        snapshotEnd: "2026-07-31 · 300000",
        investmentDrivers: [],
        netWorth: 300_000,
        year: 2026,
        month: 7,
      },
      undefined,
      formatLocaleForUiLocale("de"),
    );
    expect(prompt).toMatch(/2026-07/);
    expect(prompt).toMatch(/60\.000/);
    expect(prompt).toMatch(/2026-06-30/);
    expect(prompt).toMatch(/QCOM/);
  });
});
