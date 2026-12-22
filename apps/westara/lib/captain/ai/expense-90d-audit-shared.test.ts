import { describe, expect, it } from "vitest";

import { buildExpense90dFacts } from "@/lib/captain/ai/expense-90d-audit-shared";

const asOf = "2026-08-31";

describe("buildExpense90dFacts", () => {
  it("returns empty when 90d income and spend are missing", () => {
    expect(
      buildExpense90dFacts({
        asOf,
        scopeKey: "me",
        actuals: [{ date: "2020-01-01", flow: "expense", amount: 10 }],
      }),
    ).toEqual([]);
  });

  it("surfaces category mover, spike, and new recurring up to three facts", () => {
    const actuals = [
      {
        id: "spike-1",
        date: "2026-08-20",
        payee: "REWE",
        flow: "expense" as const,
        amount: 200,
        category: "Groceries",
      },
      {
        date: "2026-06-15",
        payee: "REWE",
        flow: "expense" as const,
        amount: 40,
        category: "Groceries",
      },
      {
        date: "2026-07-10",
        payee: "REWE",
        flow: "expense" as const,
        amount: 42,
        category: "Groceries",
      },
      {
        date: "2026-05-10",
        payee: "REWE",
        flow: "expense" as const,
        amount: 41,
        category: "Groceries",
      },
      {
        date: "2026-08-05",
        payee: "NEW STREAM",
        flow: "expense" as const,
        amount: 15,
        category: "Entertainment & Sports",
      },
      {
        date: "2026-08-12",
        payee: "NEW STREAM",
        flow: "expense" as const,
        amount: 15,
        category: "Entertainment & Sports",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 3000,
        category: "Salary",
        payee: "Employer",
      },
    ];
    for (let i = 0; i < 90; i++) {
      actuals.push({
        date: "2026-06-01",
        payee: "BASE",
        flow: "expense",
        amount: 5,
        category: "Groceries",
      });
    }
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      actuals,
    });
    expect(facts.length).toBeGreaterThan(0);
    expect(facts.length).toBeLessThanOrEqual(3);
    expect(
      facts.some((f) => f.kind === "spike" || f.kind === "new_recurring"),
    ).toBe(true);
  });

  it("maps lowercase category keys to i18n slugs for movers", () => {
    const actuals = [
      {
        date: "2026-08-10",
        flow: "expense" as const,
        amount: 1500,
        category: "rent",
      },
      {
        date: "2026-03-10",
        flow: "expense" as const,
        amount: 100,
        category: "rent",
      },
      {
        date: "2026-04-10",
        flow: "expense" as const,
        amount: 100,
        category: "rent",
      },
      {
        date: "2026-05-10",
        flow: "expense" as const,
        amount: 100,
        category: "rent",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 3000,
        category: "Salary",
      },
    ];
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      actuals,
    });
    const mover = facts.find((f) => f.kind === "category_mover");
    expect(mover?.labels.categoryKey).toBe("rent");
  });

  it("uses full insight payee titles for spikes", () => {
    const longPayee =
      "GOLFPLATZ MUSTERSTADT GOLF UND LANDWIRTSCHAFTLICHE GENOSSENSCHAFT";
    const actuals = [
      {
        id: "golf",
        date: "2026-08-20",
        payee: longPayee,
        flow: "expense" as const,
        amount: 250,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-06-15",
        payee: longPayee,
        flow: "expense" as const,
        amount: 50,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-07-15",
        payee: longPayee,
        flow: "expense" as const,
        amount: 52,
        category: "Entertainment & Sport",
      },
      {
        date: "2026-05-15",
        payee: longPayee,
        flow: "expense" as const,
        amount: 51,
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
        amount: 5,
        category: "Groceries",
      });
    }
    const facts = buildExpense90dFacts({ asOf, scopeKey: "me", actuals });
    const spike = facts.find((f) => f.kind === "spike");
    expect(spike?.labels.payee).toBeTruthy();
    expect(spike?.labels.payee?.endsWith(" G")).toBe(false);
    expect((spike?.labels.payee?.length ?? 0) > 30).toBe(true);
  });

  it("drops Art. 9 categories", () => {
    const actuals = [
      {
        date: "2026-08-20",
        payee: "Clinic",
        flow: "expense" as const,
        amount: 500,
        category: "Health & Medical",
      },
      {
        date: "2026-05-10",
        payee: "Clinic",
        flow: "expense" as const,
        amount: 50,
        category: "Health & Medical",
      },
      {
        date: "2026-08-01",
        flow: "income" as const,
        amount: 2000,
        category: "Salary",
      },
    ];
    for (let i = 0; i < 120; i++) {
      actuals.push({
        date: "2026-06-01",
        payee: "Shop",
        flow: "expense",
        amount: 20,
        category: "Health & Medical",
      });
    }
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      actuals,
    });
    expect(facts.every((f) => f.labels.categoryKey !== "health")).toBe(true);
    expect(
      facts.every((f) => !f.labels.customCategory?.includes("Health")),
    ).toBe(true);
  });
});

const AMAZON = "AMAZON EU S.A R.L., NIEDERLASSUNG DEUTSCHLAND";

describe("expense 90d audit truth", () => {
  it("does not flag a donation or a tiny median as a spike", () => {
    const church = [
      { date: "2026-05-12", amount: 2.5 },
      { date: "2026-06-12", amount: 2.5 },
      { date: "2026-07-12", amount: 2.5 },
      { date: "2026-08-18", amount: 100 },
    ];
    for (const category of ["Donations", "Other"] as const) {
      const facts = buildExpense90dFacts({
        asOf,
        scopeKey: "me",
        actuals: church.map((row) => ({
          ...row,
          payee: "Freie Gemeinde Neustadt",
          flow: "expense" as const,
          category,
        })),
      });
      expect(facts.some((fact) => fact.kind === "spike")).toBe(false);
    }
  });

  it("does not flag gifts as unusual just because one amount is larger", () => {
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      actuals: [
        { date: "2026-05-10", amount: 40 },
        { date: "2026-06-10", amount: 40 },
        { date: "2026-07-10", amount: 40 },
        { date: "2026-08-20", amount: 200 },
      ].map((row) => ({
        ...row,
        id: row.date,
        payee: "Geschenkidee",
        flow: "expense" as const,
        category: "Gifts & Events",
      })),
    });
    expect(facts.some((fact) => fact.kind === "spike")).toBe(false);
  });

  it("does not call irregular Amazon purchases a new subscription", () => {
    const dates = [
      "2026-07-02",
      "2026-07-03",
      "2026-07-04",
      "2026-07-08",
      "2026-07-09",
      "2026-07-15",
      "2026-07-16",
      "2026-07-18",
      "2026-07-22",
      "2026-07-28",
      "2026-08-01",
      "2026-08-02",
      "2026-08-03",
      "2026-08-06",
      "2026-08-09",
      "2026-08-11",
      "2026-08-14",
      "2026-08-20",
      "2026-08-27",
    ];
    const amounts = [
      12.4, 45, 8.9, 67, 22, 15, 99, 6.5, 33, 18, 54, 11, 27, 41, 9.2, 73, 16,
      38, 21,
    ];
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      contractsEnabled: true,
      actuals: dates.map((date, index) => ({
        id: `amz-${index}`,
        date,
        payee: AMAZON,
        flow: "expense" as const,
        amount: amounts[index] ?? 10,
        category: "Miscellaneous",
      })),
    });
    expect(facts.some((fact) => fact.kind === "new_recurring")).toBe(false);
    expect(facts.some((fact) => fact.href.includes("/budget/contracts"))).toBe(
      false,
    );
  });

  it("flags a new monthly subscription and links to contracts", () => {
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      contractsEnabled: true,
      actuals: [
        {
          id: "nf-1",
          date: "2026-07-05",
          payee: "NETFLIX",
          flow: "expense" as const,
          amount: 29.99,
          category: "Subscriptions",
        },
        {
          id: "nf-2",
          date: "2026-08-05",
          payee: "NETFLIX",
          flow: "expense" as const,
          amount: 29.99,
          category: "Subscriptions",
        },
      ],
    });
    const recurring = facts.filter((fact) => fact.kind === "new_recurring");
    expect(recurring).toHaveLength(1);
    expect(recurring[0]?.labels.payee).toBe("Netflix");
    expect(recurring[0]?.href).toBe("/budget/contracts");
    expect(recurring[0]?.labels.iconCategory).toBe("Subscriptions");
  });

  it("ignores a spike whose delta is under the floor", () => {
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      actuals: [
        { date: "2026-05-10", amount: 100 },
        { date: "2026-06-10", amount: 100 },
        { date: "2026-07-10", amount: 100 },
        { date: "2026-08-20", amount: 115 },
      ].map((row) => ({
        ...row,
        id: row.date,
        payee: "REWE",
        flow: "expense" as const,
        category: "Groceries",
      })),
    });
    expect(facts.some((fact) => fact.kind === "spike")).toBe(false);
  });

  it("keeps an Art. 9 payee off the card even when the cadence is monthly", () => {
    const facts = buildExpense90dFacts({
      asOf,
      scopeKey: "me",
      contractsEnabled: true,
      actuals: [
        {
          date: "2026-07-05",
          payee: "Apotheke am Markt",
          flow: "expense" as const,
          amount: 40,
          category: "Other",
        },
        {
          date: "2026-08-05",
          payee: "Apotheke am Markt",
          flow: "expense" as const,
          amount: 40,
          category: "Other",
        },
      ],
    });
    expect(facts).toEqual([]);
  });
});
