import { describe, expect, it } from "vitest";

import { activationStepIsDone } from "@/lib/captain/bridge/bridge-activation-step-done-shared";
import {
  emptyTrackingSnapshotFields,
  type FamilyWealthOnboardingSnapshot,
} from "@/lib/captain/core/family-wealth-onboarding-shared";

function snapshot(
  partial: Partial<FamilyWealthOnboardingSnapshot> = {},
): FamilyWealthOnboardingSnapshot {
  return {
    hasPortfolio: false,
    hasHousehold: false,
    hasAnyAccount: false,
    hasCashLinked: false,
    ...emptyTrackingSnapshotFields(),
    year: 2026,
    month: 8,
    ...partial,
  };
}

describe("activation step done rules", () => {
  it("ticks household name only when the captain set it", () => {
    expect(
      activationStepIsDone(
        "household-name",
        snapshot({ householdName: "Bang's Household" }),
      ),
    ).toBe(false);
    expect(
      activationStepIsDone(
        "household-name",
        snapshot({ householdName: "Haushalt von Bang" }),
      ),
    ).toBe(false);
    expect(
      activationStepIsDone(
        "household-name",
        snapshot({
          householdName: "Mario Rossi",
          suggestedHouseholdName: "Mario Rossi",
        }),
      ),
    ).toBe(false);
    expect(
      activationStepIsDone(
        "household-name",
        snapshot({ householdName: "Bang's Household" }),
        { confirmedHouseholdName: "Familie Müller" },
      ),
    ).toBe(true);
    expect(
      activationStepIsDone(
        "household-name",
        snapshot({ householdName: "Familie Müller" }),
      ),
    ).toBe(true);
  });

  it("ticks accounts once one account exists", () => {
    expect(activationStepIsDone("setup-accounts", snapshot())).toBe(false);
    expect(
      activationStepIsDone("setup-accounts", snapshot({ hasAnyAccount: true })),
    ).toBe(true);
    expect(
      activationStepIsDone(
        "setup-accounts",
        snapshot({ hasAnyAccount: true }),
        { focus: "portfolio" },
      ),
    ).toBe(true);
    expect(
      activationStepIsDone("setup-accounts", snapshot({ hasCashLinked: true })),
    ).toBe(false);
  });

  it("ticks statements only from a real import or sync", () => {
    expect(
      activationStepIsDone(
        "fetch-activity",
        snapshot({ hasHousehold: true, hasBudgetPlan: true }),
      ),
    ).toBe(false);
    expect(
      activationStepIsDone(
        "fetch-activity",
        snapshot({ hasImportedSpending: true }),
      ),
    ).toBe(true);
    expect(
      activationStepIsDone("plan-budget", snapshot({ hasBudgetPlan: false })),
    ).toBe(false);
    expect(
      activationStepIsDone("plan-budget", snapshot({ hasBudgetPlan: true })),
    ).toBe(true);
  });

  it("ticks open banking, broker, invite, and bitcoin from their facts", () => {
    expect(activationStepIsDone("open-banking", snapshot())).toBe(false);
    expect(
      activationStepIsDone(
        "open-banking",
        snapshot({ hasOpenBankingSynced: true }),
      ),
    ).toBe(true);
    expect(activationStepIsDone("broker-holdings", snapshot())).toBe(false);
    expect(
      activationStepIsDone(
        "broker-holdings",
        snapshot({ hasPortfolio: true, hasInvestmentAccount: true }),
      ),
    ).toBe(true);
    expect(
      activationStepIsDone(
        "broker-holdings",
        snapshot({ hasAnyAccount: true, hasPortfolio: false }),
      ),
    ).toBe(false);
    expect(activationStepIsDone("invite-family", snapshot())).toBe(false);
    expect(
      activationStepIsDone(
        "invite-family",
        snapshot({ hasFamilyMember: true }),
      ),
    ).toBe(true);
    expect(activationStepIsDone("btc-watch", snapshot())).toBe(false);
    expect(
      activationStepIsDone(
        "btc-watch",
        snapshot({ hasBtcWatchConnected: true }),
      ),
    ).toBe(true);
  });
});

describe("„Depot hinzugefügt“ needs a real depot (2026-12-21)", () => {
  const base = {
    hasPortfolio: true,
    hasHousehold: false,
    hasAnyAccount: true,
    hasPortfolioAccount: true,
    hasCashLinked: true,
    hasBudgetRules: false,
    hasRecentActuals: false,
    hasFleetPositions: true,
    hasRecentActivity: false,
    hasBtcWatchConnected: false,
    hasFamilyMember: false,
  } as unknown as Parameters<typeof activationStepIsDone>[1];

  it("is not done for a Giro balance or a Sachwert alone", () => {
    expect(
      activationStepIsDone("broker-holdings", {
        ...base,
        hasInvestmentAccount: false,
      }),
    ).toBe(false);
  });

  it("is done with a Depot or Bitcoin account that holds value", () => {
    expect(
      activationStepIsDone("broker-holdings", {
        ...base,
        hasInvestmentAccount: true,
      }),
    ).toBe(true);
    expect(
      activationStepIsDone("broker-holdings", {
        ...base,
        hasInvestmentAccount: true,
        hasPortfolio: false,
      }),
    ).toBe(false);
  });
});

describe("a finished setup stays finished (2026-12-21)", () => {
  it("keeps „Depot hinzugefügt“ ticked for captains done before the stricter rule", () => {
    const giroOnly = snapshot({
      hasPortfolio: true,
      hasPortfolioAccount: true,
      hasInvestmentAccount: false,
    });
    expect(activationStepIsDone("broker-holdings", giroOnly)).toBe(false);
    expect(
      activationStepIsDone("broker-holdings", {
        ...giroOnly,
        setupCoreCompleted: true,
      }),
    ).toBe(true);
    // Without any valued book the old stamp alone does not tick it.
    expect(
      activationStepIsDone("broker-holdings", {
        ...giroOnly,
        hasPortfolio: false,
        setupCoreCompleted: true,
      }),
    ).toBe(false);
  });
});
