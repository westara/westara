import { describe, expect, it } from "vitest";

import { computeBudgetEnvelopeSnapshot } from "@/lib/captain/budget/budget-envelope-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

function row(
  partial: Partial<BudgetEntryRow> & Pick<BudgetEntryRow, "category" | "flow">,
): BudgetEntryRow {
  return {
    id: partial.id ?? "id",
    year: partial.year ?? 2026,
    month: partial.month ?? 7,
    category: partial.category,
    flow: partial.flow,
    entryKind: partial.entryKind ?? "variable",
    recurrence: partial.recurrence ?? null,
    planned: partial.planned ?? 0,
    actual: partial.actual ?? 0,
    variance: (partial.actual ?? 0) - (partial.planned ?? 0),
    notes: partial.notes ?? null,
  };
}

describe("computeBudgetEnvelopeSnapshot", () => {
  it("subtracts assigned expense envelopes from cash on hand", () => {
    const snapshot = computeBudgetEnvelopeSnapshot(
      5000,
      [
        row({
          category: "Groceries",
          flow: "expense",
          planned: 400,
          actual: 120,
        }),
        row({
          category: "Salary",
          flow: "income",
          planned: 3000,
          actual: 3000,
        }),
      ],
      2026,
      7,
    );

    expect(snapshot.assigned).toBe(400);
    expect(snapshot.available).toBe(4600);
    expect(snapshot.overspent).toHaveLength(0);
  });

  it("ignores account transfers when assigning envelopes", () => {
    const snapshot = computeBudgetEnvelopeSnapshot(
      5000,
      [
        row({
          category: "Groceries",
          flow: "expense",
          planned: 400,
          actual: 120,
        }),
        row({
          category: "Account transfer",
          flow: "expense",
          planned: 2000,
          actual: 2000,
        }),
      ],
      2026,
      7,
    );

    expect(snapshot.assigned).toBe(400);
    expect(snapshot.available).toBe(4600);
    expect(snapshot.overspent).toHaveLength(0);
  });

  it("flags overspent categories", () => {
    const snapshot = computeBudgetEnvelopeSnapshot(
      2000,
      [
        row({
          category: "Dining",
          flow: "expense",
          planned: 200,
          actual: 260,
        }),
      ],
      2026,
      7,
    );

    expect(snapshot.overspent).toEqual([
      expect.objectContaining({ category: "Dining", overBy: 60 }),
    ]);
  });

  it("flags overspend when plan and rollup actual are split rows", () => {
    const snapshot = computeBudgetEnvelopeSnapshot(
      2000,
      [
        row({
          id: "plan",
          category: "Rent",
          flow: "expense",
          entryKind: "fixed",
          planned: 1000,
          actual: 0,
        }),
        row({
          id: "rollup",
          category: "Rent",
          flow: "expense",
          entryKind: "variable",
          // Null recurrence is treated as rollup marker "" in isBudgetTransactionRollupEntry.
          recurrence: null,
          notes: "Auto-rollup from transactions",
          planned: 0,
          actual: 1200,
        }),
      ],
      2026,
      7,
    );

    expect(snapshot.assigned).toBe(1000);
    expect(snapshot.overspent).toEqual([
      expect.objectContaining({
        category: "Rent",
        planned: 1000,
        actual: 1200,
        overBy: 200,
      }),
    ]);
  });
});
