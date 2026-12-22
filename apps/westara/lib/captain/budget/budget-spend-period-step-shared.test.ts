import { describe, expect, it } from "vitest";

import { BUDGET_SPEND_MONTH_ALL } from "@/lib/captain/budget/budget-period-shared";
import {
  budgetSpendScrollAnchor,
  setPendingBudgetSpendScrollAnchor,
  stepBudgetSpendPeriod,
  takePendingBudgetSpendScrollAnchor,
} from "@/lib/captain/budget/budget-spend-period-step-shared";

const MONTHS: Record<number, number[]> = {
  2024: [],
  2025: [3, 4, 11, 12],
  2026: [1, 2, 5, 12],
};
const monthsFor = (year: number) => MONTHS[year] ?? [];
const YEARS = [2026, 2025, 2024];

describe("stepBudgetSpendPeriod", () => {
  it("steps to the next month with data in the same year", () => {
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 2 }, 1, YEARS, monthsFor),
    ).toEqual({ year: 2026, month: 5 });
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 5 }, -1, YEARS, monthsFor),
    ).toEqual({ year: 2026, month: 2 });
  });

  it("crosses into the adjacent year", () => {
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 1 }, -1, YEARS, monthsFor),
    ).toEqual({ year: 2025, month: 12 });
    expect(
      stepBudgetSpendPeriod({ year: 2025, month: 12 }, 1, YEARS, monthsFor),
    ).toEqual({ year: 2026, month: 1 });
  });

  it("skips years without months and stops at the ends", () => {
    expect(
      stepBudgetSpendPeriod({ year: 2025, month: 3 }, -1, YEARS, monthsFor),
    ).toBeNull();
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 12 }, 1, YEARS, monthsFor),
    ).toBeNull();
  });

  it("steps from a month that has no data of its own", () => {
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 7 }, 1, YEARS, monthsFor),
    ).toEqual({ year: 2026, month: 12 });
    expect(
      stepBudgetSpendPeriod({ year: 2026, month: 7 }, -1, YEARS, monthsFor),
    ).toEqual({ year: 2026, month: 5 });
  });

  it("steps whole years when all months are shown", () => {
    expect(
      stepBudgetSpendPeriod(
        { year: 2026, month: BUDGET_SPEND_MONTH_ALL },
        -1,
        YEARS,
        monthsFor,
      ),
    ).toEqual({ year: 2025, month: BUDGET_SPEND_MONTH_ALL });
    expect(
      stepBudgetSpendPeriod(
        { year: 2026, month: BUDGET_SPEND_MONTH_ALL },
        1,
        YEARS,
        monthsFor,
      ),
    ).toBeNull();
  });
});

describe("budgetSpendScrollAnchor", () => {
  it("prefers bookings once their top passes the reading line", () => {
    expect(
      budgetSpendScrollAnchor({ categories: -900, bookings: 20 }, 48),
    ).toBe("bookings");
  });

  it("counts a section that landed with its scroll margin", () => {
    // jumpToActualsBookings leaves the heading 96px down under a 48px strip.
    expect(
      budgetSpendScrollAnchor({ categories: -1800, bookings: 96 }, 300),
    ).toBe("bookings");
  });

  it("falls back to categories, then to none", () => {
    expect(
      budgetSpendScrollAnchor({ categories: -10, bookings: 600 }, 48),
    ).toBe("categories");
    expect(
      budgetSpendScrollAnchor({ categories: 300, bookings: 900 }, 48),
    ).toBeNull();
    expect(
      budgetSpendScrollAnchor({ categories: null, bookings: null }, 48),
    ).toBeNull();
  });
});

describe("pending scroll anchor", () => {
  it("is read once", () => {
    setPendingBudgetSpendScrollAnchor("bookings");
    expect(takePendingBudgetSpendScrollAnchor()).toBe("bookings");
    expect(takePendingBudgetSpendScrollAnchor()).toBeNull();
  });
});
