import { describe, expect, it } from "vitest";
import {
  applyScopeHasMixedPlanned,
  applyScopeOptionLabel,
  resolveApplyScopeMonths,
  supportsBudgetApplyScope,
} from "@/lib/captain/budget/budget-apply-scope-shared";
import type { BudgetEntryRow } from "@/lib/captain/budget/budget-shared";

const rentJul: BudgetEntryRow = {
  id: "jul",
  year: 2026,
  month: 7,
  category: "Rent",
  flow: "expense",
  entryKind: "fixed",
  recurrence: "monthly",
  planned: 1200,
  actual: 0,
  variance: 0,
  notes: null,
};

const rentAug: BudgetEntryRow = {
  ...rentJul,
  id: "aug",
  month: 8,
  planned: 1250,
};

const line = {
  key: "expense:fixed:monthly:Rent",
  category: "Rent",
  flow: "expense" as const,
  entryKind: "fixed" as const,
  recurrence: "monthly" as const,
};

describe("resolveApplyScopeMonths", () => {
  it("returns anchor only for month scope", () => {
    expect(resolveApplyScopeMonths("month", 7)).toEqual([7]);
  });

  it("returns anchor through december for rest of year", () => {
    expect(resolveApplyScopeMonths("rest_of_year", 7)).toEqual([
      7, 8, 9, 10, 11, 12,
    ]);
  });

  it("returns all months for full year", () => {
    expect(resolveApplyScopeMonths("full_year", 7)).toHaveLength(12);
  });
});

describe("supportsBudgetApplyScope", () => {
  it("allows monthly fixed, no-rhythm fixed, and variable", () => {
    expect(supportsBudgetApplyScope("fixed", "monthly")).toBe(true);
    expect(supportsBudgetApplyScope("fixed", null)).toBe(true);
    expect(supportsBudgetApplyScope("variable", null)).toBe(true);
  });

  it("disallows one-off and quarterly", () => {
    expect(supportsBudgetApplyScope("one_time", null)).toBe(false);
    expect(supportsBudgetApplyScope("fixed", "quarterly")).toBe(false);
  });
});

describe("applyScopeOptionLabel", () => {
  it("names the anchor month on this-month scope", () => {
    expect(applyScopeOptionLabel("month", 8, 2026)).toBe(
      "This month only (Aug)",
    );
  });

  it("formats rest of year with month range", () => {
    expect(applyScopeOptionLabel("rest_of_year", 7, 2026)).toBe(
      "Rest of 2026 (Jul–Dec · 6 mo)",
    );
  });
});

describe("applyScopeHasMixedPlanned", () => {
  it("detects differing planned amounts in scope", () => {
    expect(
      applyScopeHasMixedPlanned(
        [rentJul, rentAug],
        line,
        2026,
        "rest_of_year",
        7,
      ),
    ).toBe(true);
  });

  it("returns false when only one month is in scope", () => {
    expect(
      applyScopeHasMixedPlanned([rentJul, rentAug], line, 2026, "month", 7),
    ).toBe(false);
  });
});
