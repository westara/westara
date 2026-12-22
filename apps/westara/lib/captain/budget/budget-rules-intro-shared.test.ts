import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  BUDGET_RULES_INTRO_DISMISSED_KEY,
  BUDGET_RULES_INTRO_SLIDES,
  budgetRulesIntroNextIndex,
  budgetRulesIntroSlideIndex,
  readBudgetRulesIntroDismissed,
  writeBudgetRulesIntroDismissed,
} from "@/lib/captain/budget/budget-rules-intro-shared";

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

describe("budget-rules-intro-shared", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      localStorage: createLocalStorageMock(),
      dispatchEvent: () => true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("persists dismiss for this browser", () => {
    expect(readBudgetRulesIntroDismissed()).toBe(false);
    writeBudgetRulesIntroDismissed();
    expect(readBudgetRulesIntroDismissed()).toBe(true);
    expect(window.localStorage.getItem(BUDGET_RULES_INTRO_DISMISSED_KEY)).toBe(
      "1",
    );
  });

  it("clamps the snap index", () => {
    const count = BUDGET_RULES_INTRO_SLIDES.length;
    expect(budgetRulesIntroSlideIndex(0, 320, count)).toBe(0);
    expect(budgetRulesIntroSlideIndex(320, 320, count)).toBe(1);
    expect(budgetRulesIntroSlideIndex(480, 320, count)).toBe(2);
    expect(budgetRulesIntroSlideIndex(900, 320, count)).toBe(2);
    expect(budgetRulesIntroSlideIndex(-40, 320, count)).toBe(0);
    expect(budgetRulesIntroSlideIndex(100, 0, count)).toBe(0);
  });

  it("wraps the auto-advance to the first slide", () => {
    const count = BUDGET_RULES_INTRO_SLIDES.length;
    expect(budgetRulesIntroNextIndex(0, count)).toBe(1);
    expect(budgetRulesIntroNextIndex(1, count)).toBe(2);
    expect(budgetRulesIntroNextIndex(2, count)).toBe(0);
    expect(budgetRulesIntroNextIndex(0, 1)).toBe(0);
  });
});
