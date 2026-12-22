import { beforeEach, describe, expect, it, vi } from "vitest";

const createMock = vi.fn();
const updateMock = vi.fn();
const getRulesMock = vi.fn();

vi.mock("@/lib/captain/budget/budget-rules", () => ({
  createBudgetRule: (...args: unknown[]) => createMock(...args),
  updateBudgetRule: (...args: unknown[]) => updateMock(...args),
  getBudgetRules: (...args: unknown[]) => getRulesMock(...args),
  applyBudgetRulesBulk: vi.fn(async () => ({ updated: 0 })),
}));

vi.mock("@/lib/captain/budget/budget-rules-analytics", () => ({
  logBudgetRulesAnalytics: vi.fn(async () => {}),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn() },
}));

import { acceptBudgetRuleSuggestions } from "@/lib/captain/budget/budget-rules-suggest";

describe("acceptBudgetRuleSuggestions dedupe", () => {
  beforeEach(() => {
    createMock.mockReset();
    updateMock.mockReset();
    getRulesMock.mockReset();
    getRulesMock.mockResolvedValue([]);
    createMock.mockImplementation(
      async (_userId: string, input: { payeeContains: string }) => ({
        row: {
          id: `created-${input.payeeContains}`,
          payeeContains: input.payeeContains,
          category: "Groceries",
          flow: "expense",
          amountMin: null,
          amountMax: null,
          priority: 100,
          lastAppliedAt: null,
          createdAt: "2026-01-01T00:00:00.000Z",
        },
        duplicates: [],
      }),
    );
  });

  it("creates one rule when two identical suggestions are accepted", async () => {
    const result = await acceptBudgetRuleSuggestions("user-1", {
      suggestions: [
        {
          action: "create",
          payeeContains: "rewe",
          category: "Groceries",
          flow: "expense",
          amountMin: null,
          amountMax: null,
          clusterId: "a",
        },
        {
          action: "create",
          payeeContains: "REWE GmbH",
          category: "Groceries",
          flow: "expense",
          amountMin: null,
          amountMax: null,
          clusterId: "b",
        },
      ],
      applyToPast: false,
    });

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(result.created).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });
});
