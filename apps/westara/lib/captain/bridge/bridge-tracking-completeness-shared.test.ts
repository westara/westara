import { describe, expect, it } from "vitest";

import { shouldShowBridgeTrackingCompleteness } from "@/lib/captain/bridge/bridge-tracking-completeness-shared";
import { emptyTrackingSnapshotFields } from "@/lib/captain/core/family-wealth-onboarding-shared";

const partialSnapshot = {
  hasPortfolio: false,
  hasHousehold: true,
  hasAnyAccount: false,
  hasCashLinked: false,
  ...emptyTrackingSnapshotFields(),
  year: 2026,
  month: 7,
};

describe("shouldShowBridgeTrackingCompleteness", () => {
  it("shows when incomplete and onboarding is hidden", () => {
    expect(
      shouldShowBridgeTrackingCompleteness({
        snapshot: partialSnapshot,
        onboardingVisible: false,
        dismissed: false,
      }),
    ).toBe(true);
  });

  it("hides when progressive onboarding card is visible", () => {
    expect(
      shouldShowBridgeTrackingCompleteness({
        snapshot: partialSnapshot,
        onboardingVisible: true,
        dismissed: false,
      }),
    ).toBe(false);
  });

  it("hides when getting started card is visible", () => {
    expect(
      shouldShowBridgeTrackingCompleteness({
        snapshot: partialSnapshot,
        onboardingVisible: false,
        gettingStartedVisible: true,
        dismissed: false,
      }),
    ).toBe(false);
  });

  it("hides when dismissed", () => {
    expect(
      shouldShowBridgeTrackingCompleteness({
        snapshot: partialSnapshot,
        onboardingVisible: false,
        dismissed: true,
      }),
    ).toBe(false);
  });

  it("hides when all pillars are complete", () => {
    expect(
      shouldShowBridgeTrackingCompleteness({
        snapshot: {
          hasPortfolio: true,
          hasHousehold: true,
          hasAnyAccount: true,
          hasPortfolioAccount: true,
          hasCashLinked: true,
          hasBudgetRules: true,
          hasRecentActuals: true,
          hasFleetPositions: true,
          hasRecentActivity: true,
          hasBtcWatchConnected: true,
          hasFamilyMember: true,
          hasBudgetPlan: true,
          householdName: null,
          suggestedHouseholdName: "Household",
          year: 2026,
          month: 7,
        },
        onboardingVisible: false,
        dismissed: false,
      }),
    ).toBe(false);
  });
});
