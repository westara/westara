import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BUDGET_ACTUALS_TREND_PLAN_DEFAULT,
  BUDGET_ACTUALS_TREND_PLAN_STORAGE_KEY,
  BUDGET_ACTUALS_TREND_SHAPE_DEFAULT,
  BUDGET_ACTUALS_TREND_SHAPE_STORAGE_KEY,
  budgetTrendBarColumnPx,
  parseBudgetActualsTrendPlan,
  parseBudgetActualsTrendShape,
  readBudgetActualsTrendPlan,
  readBudgetActualsTrendShape,
  writeBudgetActualsTrendPlan,
  writeBudgetActualsTrendShape,
} from "@/lib/captain/budget/budget-actuals-trend-view-shared";

function installTrendViewStorage() {
  const local = new Map<string, string>();
  const localStorageMock = {
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => {
      local.set(key, value);
    },
    removeItem: (key: string) => {
      local.delete(key);
    },
  };
  vi.stubGlobal("window", {
    localStorage: localStorageMock,
    dispatchEvent: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
  vi.stubGlobal("localStorage", localStorageMock);
  return { local };
}

describe("Actuals year chart view", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts on lines with the plan showing", () => {
    expect(BUDGET_ACTUALS_TREND_SHAPE_DEFAULT).toBe("lines");
    expect(BUDGET_ACTUALS_TREND_PLAN_DEFAULT).toBe(true);
    expect(readBudgetActualsTrendShape()).toBe("lines");
    expect(readBudgetActualsTrendPlan()).toBe(true);
  });

  it("parses lines, bars, and plan on or off", () => {
    expect(parseBudgetActualsTrendShape("lines")).toBe("lines");
    expect(parseBudgetActualsTrendShape("bars")).toBe("bars");
    expect(parseBudgetActualsTrendShape("columns")).toBeNull();
    expect(parseBudgetActualsTrendShape(null)).toBeNull();
    expect(parseBudgetActualsTrendPlan("on")).toBe(true);
    expect(parseBudgetActualsTrendPlan("off")).toBe(false);
    expect(parseBudgetActualsTrendPlan("true")).toBeNull();
    expect(parseBudgetActualsTrendPlan(null)).toBeNull();
  });

  it("round-trips bars and a hidden plan", () => {
    const { local } = installTrendViewStorage();
    writeBudgetActualsTrendShape("bars");
    writeBudgetActualsTrendPlan(false);
    expect(local.get(BUDGET_ACTUALS_TREND_SHAPE_STORAGE_KEY)).toBe("bars");
    expect(local.get(BUDGET_ACTUALS_TREND_PLAN_STORAGE_KEY)).toBe("off");
    expect(readBudgetActualsTrendShape()).toBe("bars");
    expect(readBudgetActualsTrendPlan()).toBe(false);
    writeBudgetActualsTrendShape("lines");
    writeBudgetActualsTrendPlan(true);
    expect(readBudgetActualsTrendShape()).toBe("lines");
    expect(readBudgetActualsTrendPlan()).toBe(true);
  });

  it("keeps air between month columns on a phone plot", () => {
    expect(budgetTrendBarColumnPx(0, 12)).toBe(8);
    expect(budgetTrendBarColumnPx(330, 0)).toBe(8);
    // Plot is 260px. A 9px column leaves about 13px between months.
    expect(budgetTrendBarColumnPx(330, 12)).toBe(9);
    const phoneBand = (330 - 70) / 12;
    expect(budgetTrendBarColumnPx(330, 12)).toBeLessThan(phoneBand * 0.55);
  });

  it("caps wide month columns so a desktop year does not become a wall", () => {
    expect(budgetTrendBarColumnPx(960, 12)).toBe(28);
  });
});
