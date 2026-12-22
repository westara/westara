import { afterEach, describe, expect, it, vi } from "vitest";

import {
  BUDGET_ACTUALS_TREND_OPEN_DEFAULT,
  BUDGET_ACTUALS_TREND_OPEN_STORAGE_KEY,
  parseBudgetActualsCardOpen,
  readBudgetActualsTrendOpen,
  writeBudgetActualsTrendOpen,
} from "@/lib/captain/budget/budget-actuals-chart-fold-shared";

function installFoldStorage() {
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

describe("Actuals chart fold", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("starts with the year chart closed", () => {
    expect(BUDGET_ACTUALS_TREND_OPEN_DEFAULT).toBe(false);
    expect(readBudgetActualsTrendOpen()).toBe(false);
  });

  it("parses on and off", () => {
    expect(parseBudgetActualsCardOpen("on")).toBe(true);
    expect(parseBudgetActualsCardOpen("off")).toBe(false);
    expect(parseBudgetActualsCardOpen("true")).toBeNull();
    expect(parseBudgetActualsCardOpen(null)).toBeNull();
  });

  it("round-trips an open year chart", () => {
    const { local } = installFoldStorage();
    writeBudgetActualsTrendOpen(true);
    expect(local.get(BUDGET_ACTUALS_TREND_OPEN_STORAGE_KEY)).toBe("on");
    expect(readBudgetActualsTrendOpen()).toBe(true);
    writeBudgetActualsTrendOpen(false);
    expect(readBudgetActualsTrendOpen()).toBe(false);
  });
});
