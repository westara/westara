import { describe, expect, it } from "vitest";

import { buildBudgetForecastDriftLine } from "@/lib/captain/budget/budget-forecast-drift-shared";

describe("budget-forecast-drift-shared", () => {
  it("hides drift when variance is too small", () => {
    expect(
      buildBudgetForecastDriftLine({
        netVariance: 20,
        expensePlanned: 2000,
      }),
    ).toBeNull();
  });

  it("shows ahead-of-plan copy for positive net variance", () => {
    const line = buildBudgetForecastDriftLine({
      netVariance: 180,
      expensePlanned: 2000,
    });
    expect(line).toMatch(/ahead of plan/i);
    expect(line).toMatch(/180/);
  });

  it("shows behind-plan copy for negative net variance", () => {
    const line = buildBudgetForecastDriftLine({
      netVariance: -220,
      expensePlanned: 2500,
    });
    expect(line).toMatch(/behind plan/i);
    expect(line).toMatch(/220/);
  });
});
