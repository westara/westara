import { describe, expect, it } from "vitest";

import {
  BUDGET_ACTUALS_ONBOARDING_MAX_BOOKINGS,
  shouldShowBudgetActualsOnboarding,
} from "@/lib/captain/budget/budget-actuals-onboarding-shared";

describe("shouldShowBudgetActualsOnboarding", () => {
  it("shows on a first look with few bookings", () => {
    expect(
      shouldShowBudgetActualsOnboarding({ dismissed: false, bookingCount: 0 }),
    ).toBe(true);
    expect(
      shouldShowBudgetActualsOnboarding({
        dismissed: false,
        bookingCount: BUDGET_ACTUALS_ONBOARDING_MAX_BOOKINGS - 1,
      }),
    ).toBe(true);
  });

  it("hides once the period is established", () => {
    expect(
      shouldShowBudgetActualsOnboarding({
        dismissed: false,
        bookingCount: BUDGET_ACTUALS_ONBOARDING_MAX_BOOKINGS,
      }),
    ).toBe(false);
    expect(
      shouldShowBudgetActualsOnboarding({ dismissed: false, bookingCount: 44 }),
    ).toBe(false);
  });

  it("stays hidden after dismiss", () => {
    expect(
      shouldShowBudgetActualsOnboarding({ dismissed: true, bookingCount: 0 }),
    ).toBe(false);
  });
});
