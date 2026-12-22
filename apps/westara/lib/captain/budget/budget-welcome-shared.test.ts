import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY,
  readBudgetSpendWelcomeDismissed,
  writeBudgetSpendWelcomeDismissed,
} from "@/lib/captain/budget/budget-welcome-shared";

function createLocalStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("budget-welcome-shared", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { localStorage: createLocalStorageMock() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists dismiss state", () => {
    expect(readBudgetSpendWelcomeDismissed()).toBe(false);
    writeBudgetSpendWelcomeDismissed(true);
    expect(readBudgetSpendWelcomeDismissed()).toBe(true);
    writeBudgetSpendWelcomeDismissed(false);
    expect(readBudgetSpendWelcomeDismissed()).toBe(false);
    expect(
      window.localStorage.getItem(BUDGET_SPEND_WELCOME_DISMISSED_STORAGE_KEY),
    ).toBeNull();
  });
});
