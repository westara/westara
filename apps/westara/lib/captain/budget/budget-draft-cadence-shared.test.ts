import { describe, expect, it } from "vitest";

import {
  alignedCadenceMonths,
  budgetDraftCadenceHintsFromRows,
  budgetDraftCadenceTargetMonths,
  inferCadenceFromLoggedMonths,
  isCadenceInferSkippedCategory,
  matchBudgetDraftCadenceHint,
  resolveBudgetDraftPlacementCadence,
  sparseContractHintApplies,
} from "@/lib/captain/budget/budget-draft-cadence-shared";

describe("alignedCadenceMonths", () => {
  it("fills the full-year quarterly grid from a late anchor", () => {
    expect(alignedCadenceMonths(9, 3)).toEqual([3, 6, 9, 12]);
  });

  it("aligns half-yearly from August back to February", () => {
    expect(alignedCadenceMonths(8, 6)).toEqual([2, 8]);
  });

  it("keeps yearly on the anchor month only", () => {
    expect(alignedCadenceMonths(3, 12)).toEqual([3]);
  });
});

describe("inferCadenceFromLoggedMonths", () => {
  it("infers quarterly from a clean 3-month gap", () => {
    expect(inferCadenceFromLoggedMonths([3, 6, 9], [280, 310, 300])).toBe(
      "quarterly",
    );
  });

  it("infers half-yearly from a 6-month gap", () => {
    expect(inferCadenceFromLoggedMonths([2, 8], [900, 900])).toBe(
      "half_yearly",
    );
  });

  it("does not infer yearly from a single month", () => {
    expect(inferCadenceFromLoggedMonths([3], [480])).toBeNull();
  });

  it("does not treat consecutive months as quarterly", () => {
    expect(inferCadenceFromLoggedMonths([1, 2], [400, 500])).toBeNull();
  });

  it("rejects mixed lump amounts on a quarterly grid", () => {
    expect(inferCadenceFromLoggedMonths([3, 6, 9], [50, 800, 60])).toBeNull();
  });

  it("does not treat a 9-month pair as quarterly", () => {
    expect(inferCadenceFromLoggedMonths([3, 12], [400, 410])).toBeNull();
    expect(inferCadenceFromLoggedMonths([1, 10], [400, 410])).toBeNull();
  });

  it("still infers quarterly when one quarter is missing", () => {
    expect(inferCadenceFromLoggedMonths([3, 6, 12], [280, 300, 310])).toBe(
      "quarterly",
    );
  });
});

describe("resolveBudgetDraftPlacementCadence", () => {
  it("prefers classified fixed cadence over inference", () => {
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Insurance",
        flow: "expense",
        entryKind: "fixed",
        recurrence: "yearly",
        loggedMonths: [3, 6, 9],
        loggedAmounts: [300, 300, 300],
        extrapolationMethod: "by_entry_kind",
      }),
    ).toBe("yearly");
  });

  it("uses a yearly contract hint for a single logged month", () => {
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Insurance",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        loggedMonths: [9],
        loggedAmounts: [480],
        extrapolationMethod: "by_entry_kind",
        hints: [{ category: "Insurance", recurrence: "yearly" }],
      }),
    ).toBe("yearly");
  });

  it("does not infer cadence for groceries", () => {
    expect(isCadenceInferSkippedCategory("Groceries")).toBe(true);
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Groceries",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        loggedMonths: [3, 6, 9],
        loggedAmounts: [80, 90, 85],
        extrapolationMethod: "by_entry_kind",
      }),
    ).toBeNull();
  });

  it("does not infer cadence for transport", () => {
    expect(isCadenceInferSkippedCategory("Transport")).toBe(true);
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Transport",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        loggedMonths: [3, 6, 9],
        loggedAmounts: [70, 80, 75],
        extrapolationMethod: "by_entry_kind",
      }),
    ).toBeNull();
  });

  it("does not apply a yearly hint to dense monthly actuals", () => {
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Subscriptions",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        loggedMonths: [1, 2, 3, 4, 5, 6],
        loggedAmounts: [15, 15, 15, 15, 15, 15],
        extrapolationMethod: "by_entry_kind",
        hints: [{ category: "Subscriptions", recurrence: "yearly" }],
      }),
    ).toBeNull();
  });

  it("does not apply sparse hints outside Smart", () => {
    expect(
      resolveBudgetDraftPlacementCadence({
        category: "Insurance",
        flow: "expense",
        entryKind: "variable",
        recurrence: null,
        loggedMonths: [9],
        loggedAmounts: [480],
        extrapolationMethod: "average",
        hints: [{ category: "Insurance", recurrence: "yearly" }],
      }),
    ).toBeNull();
  });
});

describe("sparseContractHintApplies", () => {
  it("accepts a single logged month for yearly or quarterly", () => {
    expect(sparseContractHintApplies([9], "yearly")).toBe(true);
    expect(sparseContractHintApplies([9], "quarterly")).toBe(true);
  });

  it("rejects Mar+Dec as a quarterly hint", () => {
    expect(sparseContractHintApplies([3, 12], "quarterly")).toBe(false);
  });
});

describe("matchBudgetDraftCadenceHint", () => {
  it("prefers the densest sparse cadence when two contracts share a category", () => {
    expect(
      matchBudgetDraftCadenceHint(
        [
          { category: "Insurance", recurrence: "yearly" },
          { category: "Insurance", recurrence: "quarterly" },
        ],
        "Insurance",
        "expense",
      ),
    ).toBe("quarterly");
  });
});

describe("budgetDraftCadenceTargetMonths", () => {
  it("unions logged months with the aligned grid", () => {
    expect(
      budgetDraftCadenceTargetMonths({
        scopeMode: "full_year",
        entryKind: "variable",
        loggedMonths: [9],
        placementRecurrence: "quarterly",
      }),
    ).toEqual([3, 6, 9, 12]);
  });
});

describe("budgetDraftCadenceHintsFromRows", () => {
  it("keeps active rows and maps weekly to monthly", () => {
    expect(
      budgetDraftCadenceHintsFromRows([
        { category: "Insurance", status: "active", cadence: "yearly" },
        { category: "Rent", status: "suggested", cadence: "monthly" },
        { category: "Subscriptions", status: "active", cadence: "weekly" },
        { category: null, status: "active", cadence: "monthly" },
      ]),
    ).toEqual([
      { category: "Insurance", recurrence: "yearly" },
      { category: "Subscriptions", recurrence: "monthly" },
    ]);
  });
});
