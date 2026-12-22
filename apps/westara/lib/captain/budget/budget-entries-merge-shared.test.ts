import { describe, expect, it } from "vitest";

import {
  applyReclassifyResultToRows,
  mergeBudgetEntries,
  mergeBudgetEntry,
} from "@/lib/captain/budget/budget-entries-merge-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

function row(
  partial: Partial<BudgetEntryRow> & Pick<BudgetEntryRow, "id" | "month">,
): BudgetEntryRow {
  return {
    year: 2026,
    category: "Rent",
    flow: "expense",
    entryKind: "fixed",
    recurrence: "monthly",
    planned: 1000,
    actual: 0,
    variance: -1000,
    notes: null,
    ...partial,
  };
}

const fixedLine = {
  key: "expense:fixed:monthly:Rent",
  category: "Rent",
  flow: "expense" as const,
  entryKind: "fixed" as const,
  recurrence: "monthly" as const,
};

describe("mergeBudgetEntry", () => {
  it("updates by id and appends new rows", () => {
    const jul = row({ id: "jul", month: 7, planned: 1000 });
    const updated = { ...jul, planned: 1100 };
    expect(mergeBudgetEntry([jul], updated)[0]?.planned).toBe(1100);

    const aug = row({ id: "aug", month: 8 });
    expect(mergeBudgetEntry([jul], aug)).toHaveLength(2);
  });
});

describe("mergeBudgetEntries", () => {
  it("merges many rows", () => {
    const jul = row({ id: "jul", month: 7 });
    const aug = row({ id: "aug", month: 8 });
    const next = mergeBudgetEntries(
      [jul],
      [
        { ...jul, planned: 1200 },
        { ...aug, planned: 1200 },
      ],
    );
    expect(next).toHaveLength(2);
    expect(next.find((r) => r.id === "jul")?.planned).toBe(1200);
  });
});

describe("applyReclassifyResultToRows", () => {
  it("keeps out-of-scope months on the old classification", () => {
    const jan = row({
      id: "jan",
      month: 1,
      entryKind: "variable",
      recurrence: null,
      planned: 900,
    });
    const jul = row({
      id: "jul",
      month: 7,
      entryKind: "variable",
      recurrence: null,
      planned: 1000,
    });
    const julFixed = row({
      id: "jul-fixed",
      month: 7,
      entryKind: "fixed",
      recurrence: "monthly",
      planned: 1000,
    });

    const next = applyReclassifyResultToRows(
      [jan, jul],
      {
        key: "expense:variable:once:Rent",
        category: "Rent",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
      },
      2026,
      [julFixed],
    );

    expect(next.find((r) => r.id === "jan")?.entryKind).toBe("variable");
    expect(next.find((r) => r.id === "jul")).toBeUndefined();
    expect(next.find((r) => r.id === "jul-fixed")?.entryKind).toBe("fixed");
  });

  it("is a no-op when the migrate result is empty", () => {
    const jul = row({
      id: "jul",
      month: 7,
      entryKind: "fixed",
      recurrence: "monthly",
    });
    expect(applyReclassifyResultToRows([jul], fixedLine, 2026, [])).toEqual([
      jul,
    ]);
  });
});
