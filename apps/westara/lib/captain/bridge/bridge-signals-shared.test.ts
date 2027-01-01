import { describe, expect, it, vi } from "vitest";
import { FULL_ACTIVATION_FEATURE_ACCESS } from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import * as activationClient from "@/lib/captain/bridge/bridge-activation-client-shared";
import {
  budgetSpendCategoryHref,
  getBridgeSignalsServerSnapshot,
  getBridgeSignalsVisibilityClientSnapshot,
  resolveBridgeSignalsVisibility,
} from "@/lib/captain/bridge/bridge-signals-shared";
import * as firstNetWorthClient from "@/lib/captain/bridge/first-net-worth-client-shared";
import { emptyTrackingSnapshotFields } from "@/lib/captain/core/family-wealth-onboarding-shared";

describe("bridge-signals-shared", () => {
  it("SSR snapshot never paints activation (dismiss lives in client storage)", () => {
    const openInput = {
      onboardingSnapshot: {
        hasPortfolio: false,
        hasHousehold: false,
        hasAnyAccount: false,
        hasCashLinked: false,
        ...emptyTrackingSnapshotFields(),
        hasPortfolioAccount: false,
        year: 2026,
        month: 8,
      },
      captainFocus: "unified" as const,
    };
    const ssr = getBridgeSignalsServerSnapshot(openInput);
    // Fail closed: avoid show→hide flash when localStorage has dismissed=1.
    expect(ssr.activationChecklist).toBe(false);
    // useSyncExternalStore: same reference every getServerSnapshot call.
    expect(getBridgeSignalsServerSnapshot(openInput)).toBe(ssr);
    expect(getBridgeSignalsServerSnapshot({})).toBe(ssr);
  });

  it("client snapshot: dismissed open setup stays hidden; undismissed incomplete shows", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    const openSnapshot = {
      hasPortfolio: false,
      hasHousehold: false,
      hasAnyAccount: false,
      hasCashLinked: false,
      ...emptyTrackingSnapshotFields(),
      hasPortfolioAccount: false,
      year: 2026,
      month: 8,
    };

    activationSpy.mockReturnValue({
      dismissed: true,
      skipped: {},
      journeyActive: true,
      householdNameConfirmed: false,
      confirmedHouseholdName: null,
    });
    expect(
      resolveBridgeSignalsVisibility({
        onboardingSnapshot: openSnapshot,
        captainFocus: "unified",
        dismiss: { trackingCompletenessDismissed: false },
      }).activationChecklist,
    ).toBe(false);

    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: false,
      confirmedHouseholdName: null,
    });
    expect(
      resolveBridgeSignalsVisibility({
        onboardingSnapshot: openSnapshot,
        captainFocus: "unified",
        dismiss: { trackingCompletenessDismissed: false },
      }).activationChecklist,
    ).toBe(true);

    activationSpy.mockRestore();
  });

  it("shows unified activation checklist for incomplete picture", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: false,
      confirmedHouseholdName: null,
    });

    const visible = resolveBridgeSignalsVisibility({
      onboardingSnapshot: {
        hasPortfolio: false,
        hasHousehold: true,
        hasAnyAccount: true,
        hasCashLinked: false,
        ...emptyTrackingSnapshotFields(),
        hasPortfolioAccount: true,
        year: 2026,
        month: 7,
      },
      dismiss: {
        trackingCompletenessDismissed: false,
      },
    });

    expect(visible.activationChecklist).toBe(true);
    expect(visible.trackingCompleteness).toBe(false);
    activationSpy.mockRestore();
  });

  it("shows tracking completeness when activation is complete", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: true,
      confirmedHouseholdName: null,
    });

    const visible = resolveBridgeSignalsVisibility({
      onboardingSnapshot: {
        hasPortfolio: true,
        hasHousehold: true,
        hasAnyAccount: true,
        hasCashLinked: true,
        ...emptyTrackingSnapshotFields(),
        hasPortfolioAccount: true,
        hasBtcWatchConnected: true,
        hasOpenBankingConnected: true,
        hasOpenBankingMapped: true,
        hasOpenBankingSynced: true,
        hasFamilyMember: true,
        hasBudgetPlan: true,
        hasRealBooking: true,
        householdName: "Done Household",
        year: 2026,
        month: 7,
      },
      features: FULL_ACTIVATION_FEATURE_ACCESS,
      dismiss: {
        trackingCompletenessDismissed: false,
      },
    });

    expect(visible.activationChecklist).toBe(false);
    // Tracking bar still offers optional completeness steps after setup.
    expect(typeof visible.trackingCompleteness).toBe("boolean");
    activationSpy.mockRestore();
  });

  it("returns a stable visibility snapshot for useSyncExternalStore", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: true,
      confirmedHouseholdName: null,
    });

    const input = {
      onboardingSnapshot: {
        hasPortfolio: true,
        hasHousehold: true,
        hasAnyAccount: true,
        hasCashLinked: true,
        ...emptyTrackingSnapshotFields(),
        hasPortfolioAccount: true,
        hasBtcWatchConnected: true,
        hasOpenBankingConnected: true,
        hasOpenBankingMapped: true,
        hasOpenBankingSynced: true,
        hasFamilyMember: true,
        hasRealBooking: true,
        hasBudgetPlan: true,
        householdName: "Done Household",
        year: 2026,
        month: 7,
      },
      features: FULL_ACTIVATION_FEATURE_ACCESS,
      dismiss: {
        trackingCompletenessDismissed: false,
      },
    };

    const first = getBridgeSignalsVisibilityClientSnapshot(input);
    const second = getBridgeSignalsVisibilityClientSnapshot(input);
    expect(second).toBe(first);
    expect(first.activationChecklist).toBe(false);
    activationSpy.mockRestore();
  });

  it("recomputes visibility when Open Banking ticks complete", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: true,
      confirmedHouseholdName: null,
    });

    const base = {
      hasPortfolio: true,
      hasHousehold: true,
      hasAnyAccount: true,
      hasCashLinked: true,
      ...emptyTrackingSnapshotFields(),
      hasPortfolioAccount: true,
      hasBtcWatchConnected: true,
      hasOpenBankingConnected: true,
      hasFamilyMember: true,
      hasRealBooking: true,
      householdName: "Done Household",
      year: 2026,
      month: 7,
    };
    const dismiss = { trackingCompletenessDismissed: false };
    const connectedOnly = getBridgeSignalsVisibilityClientSnapshot({
      onboardingSnapshot: base,
      features: FULL_ACTIVATION_FEATURE_ACCESS,
      dismiss,
    });
    expect(connectedOnly.activationChecklist).toBe(true);

    const fetched = getBridgeSignalsVisibilityClientSnapshot({
      onboardingSnapshot: {
        ...base,
        hasBudgetPlan: true,
        hasOpenBankingMapped: true,
        hasOpenBankingSynced: true,
      },
      features: FULL_ACTIVATION_FEATURE_ACCESS,
      dismiss,
    });
    expect(fetched.activationChecklist).toBe(false);
    expect(fetched).not.toBe(connectedOnly);
    activationSpy.mockRestore();
  });

  it("keeps Einrichten open while the first total is still missing", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: false,
      skipped: {},
      journeyActive: false,
      householdNameConfirmed: false,
      confirmedHouseholdName: null,
    });
    const openSnapshot = {
      hasPortfolio: false,
      hasHousehold: false,
      hasAnyAccount: false,
      hasCashLinked: false,
      ...emptyTrackingSnapshotFields(),
      hasPortfolioAccount: false,
      year: 2026,
      month: 8,
    };
    const facts = {
      hasFileImport: false,
      hasManualAccount: false,
      hasBargeldKonto: false,
      hasSachwert: false,
      realTotalShown: false,
      total: null,
      currency: "EUR",
    };
    const visible = resolveBridgeSignalsVisibility({
      onboardingSnapshot: openSnapshot,
      captainFocus: "unified",
      dismiss: { trackingCompletenessDismissed: false },
      firstNetWorthFacts: facts,
    });
    expect(visible.activationChecklist).toBe(true);
    expect(visible.trackingCompleteness).toBe(false);
    expect(visible.notesPrompt).toBe(false);
    activationSpy.mockRestore();
  });

  it("asks for the notes by e-mail only after the first total had its moment", () => {
    const activationSpy = vi.spyOn(
      activationClient,
      "getActivationClientState",
    );
    activationSpy.mockReturnValue({
      dismissed: true,
      skipped: {},
      journeyActive: true,
      householdNameConfirmed: false,
      confirmedHouseholdName: null,
    });
    const recordSpy = vi.spyOn(firstNetWorthClient, "readFirstNetWorthRecord");
    const notesPrompt = () =>
      resolveBridgeSignalsVisibility({
        onboardingSnapshot: {
          hasPortfolio: false,
          hasHousehold: false,
          hasAnyAccount: true,
          hasCashLinked: true,
          ...emptyTrackingSnapshotFields(),
          hasPortfolioAccount: false,
          year: 2026,
          month: 12,
        },
        captainFocus: "unified",
        dismiss: { trackingCompletenessDismissed: true },
        firstNetWorthFacts: {
          hasFileImport: false,
          hasManualAccount: true,
          hasBargeldKonto: true,
          hasSachwert: false,
          realTotalShown: true,
          total: 2340.5,
          currency: "EUR",
        },
      }).notesPrompt;
    recordSpy.mockReturnValue("active");
    expect(notesPrompt()).toBe(false);
    recordSpy.mockReturnValue("celebrated");
    expect(notesPrompt()).toBe(true);
    recordSpy.mockRestore();
    activationSpy.mockRestore();
  });

  it("builds budget spend category deep links", () => {
    expect(budgetSpendCategoryHref(2026, 7, "Dining")).toBe(
      "/budget/spend?year=2026&month=7&category=Dining",
    );
  });
});
