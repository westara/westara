export const BUDGET_ACTUALS_ONBOARDING_STORAGE_KEY =
  "captain.budget.actuals.onboarding.dismissed";

export function isBudgetActualsOnboardingDismissed(): boolean {
  if (typeof window === "undefined") return true;
  try {
    return (
      window.localStorage.getItem(BUDGET_ACTUALS_ONBOARDING_STORAGE_KEY) === "1"
    );
  } catch {
    return true;
  }
}

export function dismissBudgetActualsOnboarding(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BUDGET_ACTUALS_ONBOARDING_STORAGE_KEY, "1");
  } catch {
    // ignore quota / private mode
  }
}

/**
 * The tip is for a first look at Spend. Once the viewed period has this many
 * bookings the captain already knows the page.
 */
export const BUDGET_ACTUALS_ONBOARDING_MAX_BOOKINGS = 10;

export function shouldShowBudgetActualsOnboarding({
  dismissed,
  bookingCount,
}: {
  dismissed: boolean;
  bookingCount: number;
}): boolean {
  return !dismissed && bookingCount < BUDGET_ACTUALS_ONBOARDING_MAX_BOOKINGS;
}
