import { describe, expect, it } from "vitest";

import { emptyTrackingSnapshotFields } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  applyGoalGradient,
  buildTrackingCompleteness,
  nextIncompleteTrackingPillar,
  pillarsForFocus,
  resolveTrackingNextStep,
  shouldShowTrackingNextHint,
  TRACKING_ACCOUNTS_HREF,
  trackingPillarHref,
  trackingPillarPriority,
} from "@/lib/captain/core/progress-shared";

const emptyTracking = emptyTrackingSnapshotFields();

describe("applyGoalGradient", () => {
  it("never returns literal zero when head start is set", () => {
    expect(applyGoalGradient(0, { headStart: 15 })).toBe(15);
  });

  it("applies minimum floor for empty progress", () => {
    expect(applyGoalGradient(0, { minFloor: 12 })).toBe(12);
  });

  it("caps at 100", () => {
    expect(applyGoalGradient(140)).toBe(100);
  });
});

describe("pillarsForFocus", () => {
  it("uses three household pillars for household focus", () => {
    expect(pillarsForFocus("household")).toEqual([
      "spending",
      "cash",
      "actuals",
    ]);
  });

  it("uses three portfolio pillars for portfolio focus", () => {
    expect(pillarsForFocus("portfolio")).toEqual([
      "portfolio",
      "fleet",
      "recent-activity",
    ]);
  });
});

describe("buildTrackingCompleteness", () => {
  it("scores household pillars only for household focus", () => {
    const result = buildTrackingCompleteness(
      {
        hasHousehold: true,
        hasAnyAccount: true,
        hasPortfolioAccount: true,
        hasCashLinked: true,
        hasPortfolio: false,
        hasBudgetRules: false,
        hasRecentActuals: true,
        hasFleetPositions: false,
        hasRecentActivity: false,
        hasBtcWatchConnected: false,
        hasFamilyMember: false,
        hasBudgetPlan: false,
        householdName: null,
        suggestedHouseholdName: "Household",
        year: 2026,
        month: 7,
      },
      "household",
    );
    expect(result.total).toBe(3);
    expect(result.completed).toBe(3);
    expect(result.percent).toBe(100);
  });

  it("includes six core pillars for unified focus (rules optional)", () => {
    const result = buildTrackingCompleteness(
      {
        hasHousehold: true,
        hasAnyAccount: true,
        hasPortfolioAccount: true,
        hasCashLinked: true,
        hasPortfolio: true,
        hasBudgetRules: true,
        hasRecentActuals: true,
        hasFleetPositions: true,
        hasRecentActivity: true,
        hasBtcWatchConnected: false,
        hasFamilyMember: false,
        hasBudgetPlan: true,
        householdName: null,
        suggestedHouseholdName: "Household",
        year: 2026,
        month: 7,
      },
      "unified",
    );
    expect(result.total).toBe(6);
    expect(result.completed).toBe(6);
    expect(result.percent).toBe(100);
  });

  it("does not count budget rules toward unified completeness", () => {
    const result = buildTrackingCompleteness(
      {
        hasHousehold: true,
        hasAnyAccount: true,
        hasPortfolioAccount: true,
        hasCashLinked: true,
        hasPortfolio: true,
        hasBudgetRules: false,
        hasRecentActuals: true,
        hasFleetPositions: true,
        hasRecentActivity: true,
        hasBtcWatchConnected: false,
        hasFamilyMember: false,
        hasBudgetPlan: false,
        householdName: null,
        suggestedHouseholdName: "Household",
        year: 2026,
        month: 7,
      },
      "unified",
    );
    expect(result.completed).toBe(6);
    expect(result.percent).toBe(100);
  });

  it("scores portfolio pillars for portfolio focus", () => {
    const result = buildTrackingCompleteness(
      {
        hasHousehold: false,
        hasAnyAccount: true,
        hasCashLinked: false,
        hasPortfolio: true,
        ...emptyTracking,
        hasPortfolioAccount: true,
        hasFleetPositions: true,
        hasRecentActivity: false,
        year: 2026,
        month: 7,
      },
      "portfolio",
    );
    expect(result.total).toBe(3);
    expect(result.completed).toBe(2);
    expect(result.percent).toBe(67);
  });
});

describe("trackingPillarPriority", () => {
  it("prioritizes household data before portfolio for unified focus", () => {
    expect(trackingPillarPriority("unified")[0]).toBe("spending");
    expect(trackingPillarPriority("unified")).not.toContain("budget-rules");
  });
});

describe("shouldShowTrackingNextHint", () => {
  it("shows hint once meaningful progress is made, scaled to pillar count", () => {
    expect(shouldShowTrackingNextHint(2, 6)).toBe(false);
    expect(shouldShowTrackingNextHint(3, 6)).toBe(true);
    expect(shouldShowTrackingNextHint(5, 6)).toBe(true);
    expect(shouldShowTrackingNextHint(6, 6)).toBe(false);
    expect(shouldShowTrackingNextHint(2, 3)).toBe(true);
  });
});

describe("nextIncompleteTrackingPillar", () => {
  it("returns first incomplete pillar by priority", () => {
    const pillar = nextIncompleteTrackingPillar(
      {
        hasHousehold: true,
        hasAnyAccount: true,
        hasPortfolioAccount: true,
        hasCashLinked: false,
        hasPortfolio: true,
        hasBudgetRules: true,
        hasRecentActuals: true,
        hasFleetPositions: true,
        hasRecentActivity: true,
        hasBtcWatchConnected: false,
        hasFamilyMember: false,
        hasBudgetPlan: true,
        householdName: null,
        suggestedHouseholdName: "Household",
        year: 2026,
        month: 7,
      },
      "unified",
    );
    expect(pillar).toBe("cash");
  });

  it("returns null when all pillars are complete", () => {
    expect(
      nextIncompleteTrackingPillar(
        {
          hasHousehold: true,
          hasAnyAccount: true,
          hasPortfolioAccount: true,
          hasCashLinked: true,
          hasPortfolio: true,
          hasBudgetRules: true,
          hasRecentActuals: true,
          hasFleetPositions: true,
          hasRecentActivity: true,
          hasBtcWatchConnected: false,
          hasFamilyMember: false,
          hasBudgetPlan: true,
          householdName: null,
          suggestedHouseholdName: "Household",
          year: 2026,
          month: 7,
        },
        "unified",
      ),
    ).toBeNull();
  });
});

describe("resolveTrackingNextStep", () => {
  it("routes to Accounts when cash is next but no account exists", () => {
    expect(
      resolveTrackingNextStep(
        {
          hasHousehold: true,
          hasAnyAccount: false,
          hasCashLinked: false,
          hasPortfolio: false,
          ...emptyTracking,
          hasRecentActuals: true,
          year: 2026,
          month: 7,
        },
        "household",
      ),
    ).toEqual({
      kind: "accounts",
      href: TRACKING_ACCOUNTS_HREF,
      reason: "any",
    });
  });

  it("routes portfolio pillars to Accounts when only cash exists", () => {
    expect(
      resolveTrackingNextStep(
        {
          hasHousehold: true,
          hasAnyAccount: true,
          hasCashLinked: true,
          hasPortfolio: false,
          ...emptyTracking,
          hasPortfolioAccount: false,
          hasRecentActuals: true,
          year: 2026,
          month: 7,
        },
        "unified",
      ),
    ).toEqual({
      kind: "accounts",
      href: TRACKING_ACCOUNTS_HREF,
      reason: "portfolio",
    });
  });

  it("keeps pillar href when accounts already exist", () => {
    expect(
      resolveTrackingNextStep(
        {
          hasHousehold: true,
          hasAnyAccount: true,
          hasCashLinked: false,
          hasPortfolio: false,
          ...emptyTracking,
          hasRecentActuals: true,
          year: 2026,
          month: 7,
        },
        "household",
      ),
    ).toEqual({
      kind: "pillar",
      pillar: "cash",
      href: "/fleet?view=cash",
    });
  });

  it("does not override spending pillar when no accounts exist", () => {
    expect(
      resolveTrackingNextStep(
        {
          hasHousehold: false,
          hasAnyAccount: false,
          hasCashLinked: false,
          hasPortfolio: false,
          ...emptyTracking,
          year: 2026,
          month: 7,
        },
        "unified",
      ),
    ).toEqual({
      kind: "pillar",
      pillar: "spending",
      href: "/budget/spend?year=2026&month=7",
    });
  });
});

describe("trackingPillarHref", () => {
  it("links cash pillar to fleet cash view", () => {
    expect(
      trackingPillarHref("cash", {
        year: 2026,
        month: 7,
        hasPortfolioAccount: false,
      }),
    ).toBe("/fleet?view=cash");
  });

  it("links actuals to spend page with snapshot month", () => {
    expect(
      trackingPillarHref("actuals", {
        year: 2026,
        month: 3,
        hasPortfolioAccount: true,
      }),
    ).toBe("/budget/spend?year=2026&month=3");
  });

  it("routes recent activity to accounts without a portfolio account", () => {
    expect(
      trackingPillarHref("recent-activity", {
        year: 2026,
        month: 7,
        hasPortfolioAccount: false,
      }),
    ).toBe(TRACKING_ACCOUNTS_HREF);
    expect(
      trackingPillarHref("recent-activity", {
        year: 2026,
        month: 7,
        hasPortfolioAccount: true,
      }),
    ).toBe("/log?create=1");
  });
});
