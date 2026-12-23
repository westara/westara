import { describe, expect, it } from "vitest";

import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

import {
  bridgeCategorySpend,
  bridgeCategoryWatch,
  buildBridgeCategoryPlanRows,
} from "./bridge-category-plan-shared";

function row(overrides: Partial<BudgetEntryRow>): BudgetEntryRow {
  return {
    id: overrides.category ?? "row",
    year: 2026,
    month: 12,
    category: "Wohnen",
    flow: "expense",
    entryKind: "planned",
    recurrence: null,
    planned: 0,
    actual: 0,
    variance: 0,
    notes: null,
    ...overrides,
  } as BudgetEntryRow;
}

describe("buildBridgeCategoryPlanRows", () => {
  it("sums spent and planned per expense category, largest first", () => {
    const rows = buildBridgeCategoryPlanRows([
      row({ category: "Wohnen", planned: 1200, actual: 1200 }),
      row({ category: "Lebensmittel", planned: 400, actual: 380 }),
      row({ category: "Lebensmittel", planned: 200, actual: 270 }),
      row({ category: "Freizeit", planned: 350, actual: 0 }),
      row({ category: "Gehalt", flow: "income", planned: 5200, actual: 5200 }),
    ]);
    expect(rows).toEqual([
      { category: "Wohnen", actual: 1200, planned: 1200 },
      { category: "Lebensmittel", actual: 650, planned: 600 },
      { category: "Freizeit", actual: 0, planned: 350 },
    ]);
  });

  it("leaves out transfers and empty categories, as the month's totals do", () => {
    const rows = buildBridgeCategoryPlanRows([
      row({ category: BUDGET_ACCOUNT_TRANSFER_CATEGORY, actual: 900 }),
      row({ category: "Kleidung", planned: 0, actual: 0 }),
      row({ category: "Wohnen", planned: 1200, actual: 1100 }),
    ]);
    expect(rows).toEqual([{ category: "Wohnen", actual: 1100, planned: 1200 }]);
  });
});

describe("bridgeCategoryWatch („Wo es klemmt“, mockup G)", () => {
  const rows = [
    { category: "Other", actual: 420, planned: 180 },
    { category: "Wohnen", actual: 1200, planned: 1200 },
    { category: "Lebensmittel", actual: 650, planned: 600 },
    { category: "Geschenke", actual: 80, planned: 0 },
    { category: "Freizeit", actual: 207, planned: 350 },
    { category: "Mobilität", actual: 100, planned: 160 },
  ];

  it("pulls spending without a category out as its own action", () => {
    const watch = bridgeCategoryWatch(rows);
    expect(watch?.unassigned).toEqual({ actual: 420 });
    expect(watch?.over.map((row) => row.category)).not.toContain("Other");
  });

  it("lists what is over plan, largest overspend first", () => {
    const watch = bridgeCategoryWatch(rows);
    expect(
      watch?.over.map((row) => [row.category, row.overBy, row.room]),
    ).toEqual([
      ["Geschenke", 80, 0],
      ["Lebensmittel", 50, 0],
    ]);
    expect(watch?.overCount).toBe(2);
    expect(watch?.overMore).toBe(0);
  });

  it("sums the room of everything within plan (at plan counts, adds none)", () => {
    const watch = bridgeCategoryWatch(rows);
    expect(watch?.withinCount).toBe(3);
    expect(watch?.withinRoom).toBe(143 + 60);
  });

  it("puts over and room on one deviation scale", () => {
    const watch = bridgeCategoryWatch(rows);
    expect(watch?.deviation.rows.map((row) => row.category)).toEqual([
      "Geschenke",
      "Lebensmittel",
      "Freizeit",
      "Mobilität",
    ]);
    expect(watch?.deviation.scale).toBe(143);
  });

  it("counts over-plan rows past the limit and stays null without any plan", () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      category: `K${i}`,
      actual: 100 + i,
      planned: 50,
    }));
    const watch = bridgeCategoryWatch(many);
    expect(watch?.over).toHaveLength(5);
    expect(watch?.overMore).toBe(2);
    expect(
      bridgeCategoryWatch([{ category: "A", actual: 10, planned: 0 }]),
    ).toBeNull();
  });
});

describe("bridgeCategorySpend („Wohin das Geld ging“, no budget)", () => {
  const spent = (...rows: [string, number][]) =>
    rows.map(([category, actual]) => ({ category, actual, planned: 0 }));

  it("names the largest, sums up the rest and adds up to the month", () => {
    const rows = spent(
      ["Clothing", 13.99],
      ["Housing", 1180],
      ["Groceries", 356.4],
      ["Other", 63.25],
      ["Utilities", 147.08],
      ["Mobility", 121.3],
      ["Restaurants", 64.2],
      ["Sport", 39.9],
    );
    const spend = bridgeCategorySpend(rows);
    expect(spend?.rows.map((row) => row.category)).toEqual([
      "Housing",
      "Groceries",
      "Utilities",
      "Mobility",
      "Restaurants",
    ]);
    expect(spend?.rest?.count).toBe(2);
    expect(spend?.rest?.actual).toBeCloseTo(53.89, 10);
    expect(spend?.unassigned).toEqual({ actual: 63.25 });
    expect(spend?.scale).toBe(1180);
    const shown =
      (spend?.rows ?? []).reduce((sum, row) => sum + row.actual, 0) +
      (spend?.rest?.actual ?? 0) +
      (spend?.unassigned?.actual ?? 0);
    expect(shown).toBeCloseTo(1986.12, 10);
  });

  it("shows a sixth category instead of a line that only counts it", () => {
    const spend = bridgeCategorySpend(
      spent(["A", 6], ["B", 5], ["C", 4], ["D", 3], ["E", 2], ["F", 1]),
    );
    expect(spend?.rows).toHaveLength(6);
    expect(spend?.rest).toBeNull();
  });

  it("keeps the bars inside the card when the rest is the largest sum", () => {
    const spend = bridgeCategorySpend(
      spent(
        ...Array.from(
          { length: 12 },
          (_, i) => [`K${i}`, 10] as [string, number],
        ),
      ),
    );
    expect(spend?.scale).toBe(70);
  });

  it("has nothing to show with a plan or an empty month", () => {
    expect(bridgeCategorySpend([])).toBeNull();
    expect(bridgeCategorySpend(spent(["A", 0]))).toBeNull();
    expect(
      bridgeCategorySpend([
        ...spent(["A", 10]),
        { category: "B", actual: 0, planned: 50 },
      ]),
    ).toBeNull();
    expect(bridgeCategorySpend(spent(["Other", 20]))).toEqual({
      rows: [],
      rest: null,
      unassigned: { actual: 20 },
      scale: 0,
    });
  });
});
