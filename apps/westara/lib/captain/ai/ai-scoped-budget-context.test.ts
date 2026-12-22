import { describe, expect, it } from "vitest";
import {
  buildBudgetMonthContextBlock,
  sortCategoriesByPlanVariance,
} from "@/lib/captain/ai/ai-scoped-budget-context";
import { buildArt9XaiOutboundForInsights } from "@/lib/captain/ai/art9-xai-outbound-shared";
import type {
  BudgetCategoryBreakdown,
  BudgetEntryRow,
} from "@/lib/captain/budget/budget-shared";

function row(
  category: string,
  planned: number,
  actual: number,
): BudgetCategoryBreakdown {
  return {
    id: category,
    category,
    flow: "expense",
    entryKind: "variable",
    recurrence: null,
    planned,
    actual,
    variance: actual - planned,
    sharePct: 0,
    spentPct: null,
    notes: null,
  };
}

describe("ai-scoped-budget-context", () => {
  it("sorts categories by largest plan vs actual variance", () => {
    const sorted = sortCategoriesByPlanVariance(
      [
        row("Coffee", 50, 120),
        row("Rent", 1000, 1000),
        row("Groceries", 400, 250),
      ],
      2,
    );
    expect(sorted.map((c) => c.category)).toEqual(["Groceries", "Coffee"]);
  });

  it("omits Art. 9 categories from automatic month context for xAI", () => {
    const rows: BudgetEntryRow[] = [
      {
        id: "1",
        year: 2026,
        month: 3,
        category: "Health & Medical",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        planned: 100,
        actual: 400,
        variance: 300,
        notes: null,
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
      {
        id: "2",
        year: 2026,
        month: 3,
        category: "Groceries",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        planned: 200,
        actual: 350,
        variance: 150,
        notes: null,
        updatedAt: "2026-03-01T00:00:00.000Z",
      },
    ];
    const block = buildBudgetMonthContextBlock(rows, 2026, 3, {
      xaiArt9: buildArt9XaiOutboundForInsights("de", {}),
    });
    expect(block).not.toContain("Health & Medical");
    expect(block).toContain("Groceries");
  });
});
