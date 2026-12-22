import { describe, expect, it } from "vitest";

import { buildCategoryMovers90d } from "@/lib/captain/ai/cfo-pack-shared";

describe("buildCategoryMovers90d", () => {
  it("ranks categories by spend increase vs the prior 90 days", () => {
    const asOf = "2026-08-31";
    const actuals = [
      {
        date: "2026-08-10",
        flow: "expense" as const,
        amount: 200,
        category: "Groceries",
      },
      {
        date: "2026-06-10",
        flow: "expense" as const,
        amount: 40,
        category: "Groceries",
      },
      {
        date: "2026-05-10",
        flow: "expense" as const,
        amount: 40,
        category: "Groceries",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 2000,
        category: "Salary",
      },
    ];
    const movers = buildCategoryMovers90d(actuals, asOf, {
      minDelta: 50,
      minPrevious: 25,
    });
    expect(movers[0]?.category).toBe("Groceries");
    expect(movers[0]?.delta).toBeGreaterThanOrEqual(50);
  });
});
