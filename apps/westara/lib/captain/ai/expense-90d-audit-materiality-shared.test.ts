import { describe, expect, it } from "vitest";

import {
  detectCategoryTimingNote,
  passesCategoryMoverMateriality,
  passesNewRecurringCadence,
  passesSpikeMateriality,
} from "@/lib/captain/ai/expense-90d-audit-materiality-shared";
import { buildExpense90dFacts } from "@/lib/captain/ai/expense-90d-audit-shared";

describe("expense-90d materiality", () => {
  const asOf = "2026-08-31";

  it("suppresses small spike amounts", () => {
    const actuals = [
      {
        id: "small",
        date: "2026-08-20",
        payee: "GOLF CLUB",
        flow: "expense" as const,
        amount: 20,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-06-15",
        payee: "GOLF CLUB",
        flow: "expense" as const,
        amount: 15,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-07-10",
        payee: "GOLF CLUB",
        flow: "expense" as const,
        amount: 16,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-05-10",
        payee: "GOLF CLUB",
        flow: "expense" as const,
        amount: 15,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 3000,
        category: "Salary",
      },
    ];
    for (let i = 0; i < 90; i++) {
      actuals.push({
        date: "2026-06-01",
        payee: "BASE",
        flow: "expense",
        amount: 30,
        category: "Groceries",
      });
    }
    const facts = buildExpense90dFacts({ asOf, scopeKey: "me", actuals });
    expect(facts.some((f) => f.kind === "spike")).toBe(false);
  });

  it("skips category movers when rent doubled across two months in the quarter", () => {
    const mover = {
      category: "Rent",
      current90: 3993,
      previous90: 2994.8,
      delta: 998.3,
    };
    const actuals = [
      {
        date: "2026-09-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-09-15",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-08-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-07-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-06-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-05-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-10-08",
        flow: "income" as const,
        amount: 3200,
        category: "Salary",
      },
    ];
    expect(passesCategoryMoverMateriality(actuals, "2026-10-08", mover)).toBe(
      false,
    );
  });

  it("skips category movers when rent is paid three times in one month", () => {
    const mover = {
      category: "Rent",
      current90: 3993,
      previous90: 1234.5,
      delta: 1234.5,
    };
    const actuals = [
      {
        date: "2026-09-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-09-10",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-09-20",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-08-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-07-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-06-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-05-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-10-08",
        flow: "income" as const,
        amount: 3200,
        category: "Salary",
      },
    ];
    expect(
      detectCategoryTimingNote(actuals, "Rent", "2026-10-08", mover),
    ).not.toBeNull();
    expect(passesCategoryMoverMateriality(actuals, "2026-10-08", mover)).toBe(
      false,
    );
  });

  it("skips category movers that look like double rent timing", () => {
    const mover = {
      category: "Rent",
      current90: 2000,
      previous90: 1000,
      delta: 1000,
    };
    const actuals = [
      {
        date: "2026-08-01",
        flow: "expense" as const,
        amount: 1000,
        category: "Rent",
      },
      {
        date: "2026-08-28",
        flow: "expense" as const,
        amount: 1000,
        category: "Rent",
      },
      {
        date: "2026-05-10",
        flow: "expense" as const,
        amount: 1000,
        category: "Rent",
      },
      {
        date: "2026-06-10",
        flow: "expense" as const,
        amount: 1000,
        category: "Rent",
      },
      {
        date: "2026-07-10",
        flow: "expense" as const,
        amount: 1000,
        category: "Rent",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 4000,
        category: "Salary",
      },
    ];
    expect(
      detectCategoryTimingNote(actuals, "Rent", asOf, mover),
    ).not.toBeNull();
    expect(passesCategoryMoverMateriality(actuals, asOf, mover)).toBe(false);
  });

  it("still flags a real raise when the new amount is charged twice", () => {
    // Prior median ≈ 998; Sep has two 1600 charges (raise, not catch-up).
    const asOfRaise = "2026-09-30";
    const mover = {
      category: "Rent",
      current90: 1600 + 1600 + 998.25,
      previous90: 998.25 * 3,
      delta: 1600 + 1600 + 998.25 - 998.25 * 3,
    };
    const actuals = [
      {
        date: "2026-09-01",
        flow: "expense" as const,
        amount: 1600,
        category: "Rent",
      },
      {
        date: "2026-09-15",
        flow: "expense" as const,
        amount: 1600,
        category: "Rent",
      },
      {
        date: "2026-08-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-07-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-06-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-05-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-04-01",
        flow: "expense" as const,
        amount: 998.25,
        category: "Rent",
      },
      {
        date: "2026-09-01",
        flow: "income" as const,
        amount: 4000,
        category: "Salary",
      },
    ];
    expect(
      detectCategoryTimingNote(actuals, "Rent", asOfRaise, mover),
    ).toBeNull();
    expect(passesCategoryMoverMateriality(actuals, asOfRaise, mover)).toBe(
      true,
    );
  });

  it("still flags material groceries when payments double in a month", () => {
    const mover = {
      category: "Groceries",
      current90: 2700,
      previous90: 1350,
      delta: 1350,
    };
    const actuals: Array<{
      date: string;
      flow: "expense";
      amount: number;
      category: string;
    }> = [];
    for (let day = 11; day <= 31; day++) {
      actuals.push({
        date: `2026-07-${String(day).padStart(2, "0")}`,
        flow: "expense",
        amount: 15,
        category: "Groceries",
      });
      actuals.push({
        date: `2026-08-${String(day).padStart(2, "0")}`,
        flow: "expense",
        amount: 30,
        category: "Groceries",
      });
    }
    for (const month of ["2026-03", "2026-04", "2026-05", "2026-06"]) {
      actuals.push({
        date: `${month}-10`,
        flow: "expense",
        amount: 100,
        category: "Groceries",
      });
    }
    expect(detectCategoryTimingNote(actuals, "Groceries", asOf, mover)).toBe(
      null,
    );
    expect(passesCategoryMoverMateriality(actuals, asOf, mover)).toBe(true);
  });

  it("passes a material category mover with stable history", () => {
    const mover = {
      category: "Groceries",
      current90: 900,
      previous90: 300,
      delta: 600,
    };
    const actuals = [
      {
        date: "2026-08-10",
        flow: "expense" as const,
        amount: 900,
        category: "Groceries",
      },
      {
        date: "2026-03-10",
        flow: "expense" as const,
        amount: 100,
        category: "Groceries",
      },
      {
        date: "2026-04-10",
        flow: "expense" as const,
        amount: 100,
        category: "Groceries",
      },
      {
        date: "2026-05-10",
        flow: "expense" as const,
        amount: 100,
        category: "Groceries",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 3000,
        category: "Salary",
      },
    ];
    expect(passesCategoryMoverMateriality(actuals, asOf, mover)).toBe(true);
  });

  it("evaluates spike materiality from median baseline", () => {
    const payee = "REWE SAGT DANKE";
    expect(
      passesSpikeMateriality(
        [
          {
            date: "2026-08-20",
            flow: "expense",
            amount: 200,
            category: "Groceries",
            payee,
          },
          {
            date: "2026-06-15",
            flow: "expense",
            amount: 40,
            category: "Groceries",
            payee,
          },
          {
            date: "2026-05-15",
            flow: "expense",
            amount: 40,
            category: "Groceries",
            payee,
          },
          {
            date: "2026-07-15",
            flow: "expense",
            amount: 40,
            category: "Groceries",
            payee,
          },
          {
            date: "2026-08-01",
            flow: "income",
            amount: 2000,
            category: "Salary",
          },
        ],
        asOf,
        {
          id: "1",
          date: "2026-08-20",
          payee,
          amount: 200,
          category: "Groceries",
          medianBaseline: 40,
        },
      ),
    ).toBe(true);
  });

  it("rejects a category mover under the absolute and relative floor", () => {
    const mover = {
      category: "Groceries",
      current90: 430,
      previous90: 400,
      delta: 30,
    };
    const actuals = ["2026-03", "2026-04", "2026-05", "2026-06", "2026-07"].map(
      (month) => ({
        date: `${month}-10`,
        flow: "expense" as const,
        amount: 80,
        category: "Groceries",
      }),
    );
    actuals.push({
      date: "2026-08-10",
      flow: "expense" as const,
      amount: 110,
      category: "Groceries",
    });
    expect(passesCategoryMoverMateriality(actuals, asOf, mover)).toBe(false);
  });

  it("accepts a monthly cadence and rejects irregular gaps", () => {
    const monthly = [
      {
        date: "2026-07-05",
        payee: "Netflix",
        flow: "expense" as const,
        amount: 29.99,
        category: "Subscriptions",
      },
      {
        date: "2026-08-05",
        payee: "Netflix",
        flow: "expense" as const,
        amount: 29.99,
        category: "Subscriptions",
      },
    ];
    expect(passesNewRecurringCadence(monthly, asOf, "Netflix")).toBe(true);
    const irregular = [
      { date: "2026-07-02", amount: 12 },
      { date: "2026-07-03", amount: 48 },
      { date: "2026-07-09", amount: 7 },
      { date: "2026-08-01", amount: 90 },
    ].map((row) => ({
      ...row,
      payee: "Amazon",
      flow: "expense" as const,
      category: "Miscellaneous",
    }));
    expect(passesNewRecurringCadence(irregular, asOf, "Amazon")).toBe(false);
  });
});
