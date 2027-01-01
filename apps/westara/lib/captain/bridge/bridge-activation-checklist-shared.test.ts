import { describe, expect, it, vi } from "vitest";
import {
  ACTIVATION_FETCH_HAND_HREF,
  activationBankHintFor,
  activationCoreStepIdsForFocus,
  activationCurrentPlanBadge,
  activationDismissHref,
  activationProgressPercent,
  activationStepIdsForChecklist,
  activationStepIdsForFocus,
  activationStepOpensBankConnect,
  activationStepRowHref,
  activationUnlockPlanBadge,
  applyLiveSetupProgressToOnboardingSnapshot,
  BRIDGE_ACTIVATION_DISMISSED_KEY,
  BRIDGE_SETUP_HREF,
  bridgeSetupEmptyTileHref,
  bridgeSetupEmptyTileIdsForFocus,
  buildActivationChecklist,
  buildActivationUpgradeHref,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
  FULL_ACTIVATION_FEATURE_ACCESS,
  firstOpenActivationStepId,
  resolveActivationPlanLock,
  shouldHideEmptyBridgeChrome,
  shouldShowActivationChecklist,
  shouldShowActivationChecklistResume,
  shouldShowBridgeSetupEmptyNudge,
  shouldShowSetupNavEntry,
  shouldSoftReopenSetupForFamilyName,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  BRIDGE_ACTIVATION_HOUSEHOLD_NAME_KEY,
  confirmActivationHouseholdName,
  dismissActivationChecklist,
  getActivationClientState,
  setActivationStorageUserId,
} from "@/lib/captain/bridge/bridge-activation-client-shared";
import { emptyTrackingSnapshotFields } from "@/lib/captain/core/family-wealth-onboarding-shared";

const emptySnapshot = {
  hasPortfolio: false,
  hasHousehold: false,
  hasAnyAccount: false,
  hasCashLinked: false,
  ...emptyTrackingSnapshotFields(),
  hasPortfolioAccount: false,
  year: 2026,
  month: 8,
};

/** Open commercial gates — product-path tests that are not about plan locks. */
const openFeatures = FULL_ACTIVATION_FEATURE_ACCESS;

describe("bridge-activation-checklist-shared", () => {
  it("scopes dismiss flags per user so new accounts are not pre-dismissed", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
      dispatchEvent: () => true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    setActivationStorageUserId("user-a");
    dismissActivationChecklist();
    expect(getActivationClientState().dismissed).toBe(true);
    expect(store.get(`${BRIDGE_ACTIVATION_DISMISSED_KEY}.user-a`)).toBe("1");

    // New captain on same browser — no shared dismiss.
    setActivationStorageUserId("user-b");
    expect(getActivationClientState().dismissed).toBe(false);
    expect(
      store.get(`${BRIDGE_ACTIVATION_DISMISSED_KEY}.user-b`),
    ).toBeUndefined();

    setActivationStorageUserId(null);
    vi.unstubAllGlobals();
  });

  it("builds focus-aware base step ids without household-name", () => {
    expect(activationStepIdsForFocus("household")).toEqual([
      "setup-accounts",
      "fetch-activity",
      "plan-budget",
      "invite-family",
    ]);
    expect(activationStepIdsForFocus("portfolio")).toEqual([
      "setup-accounts",
      "broker-holdings",
      "btc-watch",
      "invite-family",
    ]);
    expect(activationCoreStepIdsForFocus("portfolio")).toEqual([
      "setup-accounts",
      "broker-holdings",
    ]);
    expect(activationCoreStepIdsForFocus("portfolio")).not.toContain(
      "fetch-activity",
    );
    expect(activationCoreStepIdsForFocus("household")).toEqual([
      "setup-accounts",
      "fetch-activity",
      "plan-budget",
    ]);
    expect(activationCoreStepIdsForFocus("unified")).toEqual([
      "setup-accounts",
      "fetch-activity",
      "broker-holdings",
      "plan-budget",
    ]);
    expect(activationStepIdsForFocus("unified")).toEqual([
      "setup-accounts",
      "fetch-activity",
      "broker-holdings",
      "plan-budget",
      "btc-watch",
      "invite-family",
    ]);
  });

  it("keeps household name out of the checklist even when invites are open", () => {
    expect(
      activationStepIdsForChecklist("unified", {
        household_invites: false,
        bank_open_banking: false,
      }),
    ).not.toContain("household-name");
    expect(activationStepIdsForChecklist("unified", openFeatures)).toEqual([
      "setup-accounts",
      "fetch-activity",
      "broker-holdings",
      "plan-budget",
      "btc-watch",
      "invite-family",
    ]);
    expect(
      activationStepIdsForChecklist("unified", openFeatures),
    ).not.toContain("household-name");
    expect(
      shouldSoftReopenSetupForFamilyName({
        hadHouseholdInvites: false,
        hasHouseholdInvites: true,
        householdNameComplete: false,
      }),
    ).toBe(true);
    expect(
      shouldSoftReopenSetupForFamilyName({
        hadHouseholdInvites: false,
        hasHouseholdInvites: true,
        householdNameComplete: true,
      }),
    ).toBe(false);
    expect(
      shouldSoftReopenSetupForFamilyName({
        hadHouseholdInvites: true,
        hasHouseholdInvites: true,
        householdNameComplete: false,
      }),
    ).toBe(false);
  });

  it("counts core steps in n/m; optional invite does not", () => {
    const model = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        householdName: "Max",
      },
      focus: "household",
      skipped: { "fetch-activity": true },
      skipEnabled: true,
      features: openFeatures,
    });

    expect(model.completed).toBe(2);
    expect(model.total).toBe(3);
    expect(model.steps).toHaveLength(4);
    expect(model.hasOpenSteps).toBe(true);
    expect(model.hasOpenRequired).toBe(true);
    expect(model.allResolved).toBe(false);
    expect(model.optionalSteps.map((s) => s.id)).toEqual(["invite-family"]);
    expect(model.steps.find((s) => s.id === "setup-accounts")?.status).toBe(
      "done",
    );
    expect(model.steps.map((s) => s.id)).not.toContain("household-name");
    expect(model.steps.find((s) => s.id === "fetch-activity")?.status).toBe(
      "skipped",
    );
    expect(model.steps.find((s) => s.id === "plan-budget")?.status).toBe(
      "todo",
    );
    expect(model.steps.find((s) => s.id === "invite-family")?.status).toBe(
      "todo",
    );
    expect(model.roadmapSteps).toHaveLength(0);
  });

  it("omits household-name on Free (no invites)", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "unified",
      features: {
        household_invites: false,
        bank_open_banking: false,
        openBankingLive: false,
        planId: "saas_free",
      },
    });
    expect(model.steps.map((s) => s.id)).not.toContain("household-name");
    expect(firstOpenActivationStepId(model.steps)).toBe("setup-accounts");
    expect(model.steps).toHaveLength(6);
    expect(model.total).toBe(4);
    expect(model.optionalSteps.map((s) => s.id)).toEqual([
      "btc-watch",
      "invite-family",
    ]);
  });

  it("defaults commercial features fail-closed (plan lock invite)", () => {
    expect(DEFAULT_ACTIVATION_FEATURE_ACCESS.household_invites).toBe(false);
    expect(DEFAULT_ACTIVATION_FEATURE_ACCESS.bank_open_banking).toBe(false);
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
    });
    expect(model.steps.find((s) => s.id === "invite-family")?.status).toBe(
      "plan_locked",
    );
  });

  it("routes setup-accounts step to accounts hub", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      features: openFeatures,
    });
    expect(model.steps.find((s) => s.id === "setup-accounts")?.href).toBe(
      "/accounts",
    );
  });

  it("activationStepRowHref: done product steps stay clickable; household/coming_soon do not", () => {
    expect(
      activationStepRowHref({
        id: "setup-accounts",
        status: "done",
        href: "/accounts",
      }),
    ).toBe("/accounts");
    expect(
      activationStepRowHref({
        id: "connect-bank",
        status: "done",
        href: "/budget/spend?import=1",
      }),
    ).toBe("/budget/spend?import=1");
    expect(
      activationStepRowHref({
        id: "btc-watch",
        status: "done",
        href: "/accounts",
      }),
    ).toBe("/accounts");
    expect(
      activationStepRowHref({
        id: "household-name",
        status: "done",
        href: "/settings/household",
      }),
    ).toBeNull();
    expect(
      activationStepRowHref({
        id: "open-banking",
        status: "coming_soon",
        href: "/budget/spend",
      }),
    ).toBeNull();
    expect(
      activationStepRowHref({
        id: "invite-family",
        status: "todo",
        href: "/settings/household",
      }),
    ).toBe("/settings/household");
    expect(
      activationStepRowHref({
        id: "invite-family",
        status: "plan_locked",
        href: "/settings/billing?plan=family&source=setup_invite_family",
      }),
    ).toBe("/settings/billing?plan=family&source=setup_invite_family");
  });

  it("opens the bank picker from Einrichten instead of routing away", () => {
    expect(
      activationStepOpensBankConnect({
        id: "open-banking",
        status: "todo",
      }),
    ).toBe(true);
    expect(
      activationStepOpensBankConnect({
        id: "open-banking",
        status: "plan_locked",
      }),
    ).toBe(true);
    expect(
      activationStepOpensBankConnect({
        id: "open-banking",
        status: "done",
      }),
    ).toBe(false);
    expect(
      activationStepOpensBankConnect({
        id: "connect-bank",
        status: "todo",
      }),
    ).toBe(false);
    expect(
      activationStepOpensBankConnect({
        id: "fetch-activity",
        status: "todo",
      }),
    ).toBe(true);
    expect(
      activationStepOpensBankConnect({
        id: "fetch-activity",
        status: "done",
      }),
    ).toBe(false);
  });

  it("puts bank first when the plan can connect, and import first otherwise", () => {
    const entitled = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      features: openFeatures,
    });
    const activity = entitled.steps.find((s) => s.id === "fetch-activity");
    expect(activity?.href).toBe("/budget/spend?import=1");
    expect(activity?.status).toBe("todo");
    expect(activity?.activityPrimary).toBe("bank");
    expect(activity?.activityBankHidden).toBeUndefined();
    expect(activity?.activityBankLocked).toBeUndefined();

    const free = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      features: {
        household_invites: false,
        bank_open_banking: false,
        openBankingLive: true,
        planId: "saas_free",
      },
    });
    const locked = free.steps.find((s) => s.id === "fetch-activity");
    expect(locked?.status).toBe("todo");
    expect(locked?.activityPrimary).toBe("import");
    expect(locked?.activityBankLocked).toBe(true);

    const offline = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      features: {
        household_invites: true,
        bank_open_banking: true,
        openBankingLive: false,
      },
    });
    const hidden = offline.steps.find((s) => s.id === "fetch-activity");
    expect(hidden?.activityPrimary).toBe("import");
    expect(hidden?.activityBankHidden).toBe(true);

    const done = buildActivationChecklist({
      snapshot: { ...emptySnapshot, hasRealBooking: true },
      focus: "household",
      features: openFeatures,
    });
    expect(done.steps.find((s) => s.id === "fetch-activity")?.status).toBe(
      "done",
    );
    expect(
      done.steps.find((s) => s.id === "fetch-activity")?.activityPrimary,
    ).toBeUndefined();
  });

  it("routes spending step to Actuals bank import", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      features: openFeatures,
    });
    expect(model.steps.find((s) => s.id === "fetch-activity")?.href).toBe(
      "/budget/spend?import=1",
    );
  });

  it("routes broker step to import wizard with secondary invest capture", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "portfolio",
      features: openFeatures,
    });
    const broker = model.steps.find((s) => s.id === "broker-holdings");
    expect(broker?.href).toBe("/import");
    expect(broker?.secondaryHref).toBe("/accounts");

    const withPortfolioAccount = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasPortfolioAccount: true,
      },
      focus: "portfolio",
      features: openFeatures,
    });
    expect(
      withPortfolioAccount.steps.find((s) => s.id === "broker-holdings")
        ?.secondaryHref,
    ).toBe("/log?create=1");
  });

  it("marks setup-accounts done once one account exists", () => {
    const empty = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "unified",
      features: openFeatures,
    });
    expect(empty.steps.find((s) => s.id === "setup-accounts")?.status).toBe(
      "todo",
    );

    const withAccount = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
      },
      focus: "unified",
      features: openFeatures,
    });
    expect(
      withAccount.steps.find((s) => s.id === "setup-accounts")?.status,
    ).toBe("done");
  });

  it("marks broker done and completes the portfolio setup ring without fetch-activity", () => {
    const model = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        hasPortfolio: true,
        hasPortfolioAccount: true,
        hasInvestmentAccount: true,
      },
      focus: "portfolio",
      features: openFeatures,
    });
    expect(model.steps.find((s) => s.id === "broker-holdings")?.status).toBe(
      "done",
    );
    expect(model.steps.find((s) => s.id === "fetch-activity")).toBeUndefined();
    expect(model.goalCompleted).toBe(2);
    expect(model.goalTotal).toBe(2);
    expect(model.allResolved).toBe(true);
  });

  it("does not mark broker done from Activity alone (needs hasPortfolio)", () => {
    const model = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasRecentActivity: true,
        hasPortfolioAccount: true,
      },
      focus: "portfolio",
      features: openFeatures,
    });
    expect(model.steps.find((s) => s.id === "broker-holdings")?.status).toBe(
      "todo",
    );
  });

  it("latches live setup-progress hasPortfolio onto SSR after import", () => {
    const staleSsr = applyLiveSetupProgressToOnboardingSnapshot(emptySnapshot, {
      hasPortfolio: true,
      hasInvestmentAccount: true,
    });
    expect(staleSsr.hasPortfolio).toBe(true);
    expect(staleSsr.hasHousehold).toBe(false);
    const model = buildActivationChecklist({
      snapshot: staleSsr,
      focus: "portfolio",
      features: openFeatures,
    });
    expect(model.steps.find((s) => s.id === "broker-holdings")?.status).toBe(
      "done",
    );

    expect(
      applyLiveSetupProgressToOnboardingSnapshot(emptySnapshot, {
        hasPortfolio: false,
      }).hasPortfolio,
    ).toBe(false);
  });

  it("latches the Depot from the live read, not from a valued book (2026-12-21)", () => {
    // A Giro-only import values the book but adds no Depot.
    const giro = applyLiveSetupProgressToOnboardingSnapshot(emptySnapshot, {
      hasPortfolio: true,
      hasInvestmentAccount: false,
    });
    expect(giro.hasPortfolio).toBe(true);
    expect(giro.hasInvestmentAccount).not.toBe(true);
    expect(
      buildActivationChecklist({
        snapshot: giro,
        focus: "portfolio",
        features: openFeatures,
      }).steps.find((s) => s.id === "broker-holdings")?.status,
    ).toBe("todo");

    // A Depot added beside a Giro book that was already valued.
    const beside = applyLiveSetupProgressToOnboardingSnapshot(
      { ...emptySnapshot, hasPortfolio: true, hasInvestmentAccount: false },
      { hasPortfolio: true, hasInvestmentAccount: true },
    );
    expect(beside.hasInvestmentAccount).toBe(true);
    expect(
      buildActivationChecklist({
        snapshot: beside,
        focus: "portfolio",
        features: openFeatures,
      }).steps.find((s) => s.id === "broker-holdings")?.status,
    ).toBe("done");
  });

  it("leaves the setup hand-off out of the URL on close, keeps the rest (2026-12-21)", () => {
    expect(
      activationDismissHref(
        "/bridge/household",
        "person=anna&setup=1&from=onboarding",
      ),
    ).toBe("/bridge/household?person=anna");
    expect(activationDismissHref("/bridge/wealth", "?setup=1")).toBe(
      "/bridge/wealth",
    );
    expect(activationDismissHref("/bridge/wealth", "from=import&setup=1")).toBe(
      "/bridge/wealth?from=import",
    );
    expect(activationDismissHref(null, "setup=1&person=me")).toBe(
      "/bridge?person=me",
    );
  });

  it("shows checklist while any product step is open (equal weight)", () => {
    expect(
      shouldShowActivationChecklist({
        snapshot: emptySnapshot,
        focus: "unified",
      }),
    ).toBe(true);

    // Core done. Bitcoin still open does not keep the card.
    expect(
      shouldShowActivationChecklist({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasPortfolio: true,
          hasPortfolioAccount: true,
        },
        focus: "unified",
        journeyActive: false,
      }),
    ).toBe(false);

    // Core skipped. An open invite does not keep the card.
    expect(
      shouldShowActivationChecklist({
        snapshot: emptySnapshot,
        focus: "household",
        skipped: {
          "setup-accounts": true,
          "fetch-activity": true,
          "plan-budget": true,
        },
        skipEnabled: true,
        features: openFeatures,
      }),
    ).toBe(false);

    expect(
      shouldShowActivationChecklist({
        snapshot: emptySnapshot,
        dismissed: true,
      }),
    ).toBe(false);

    // All product steps done — hide even if journey was active
    expect(
      shouldShowActivationChecklist({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasHousehold: true,
          hasCashLinked: true,
          hasPortfolio: true,
          hasPortfolioAccount: true,
          hasBtcWatchConnected: true,
          hasOpenBankingConnected: true,
          hasOpenBankingMapped: true,
          hasOpenBankingSynced: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasFamilyMember: true,
          householdName: "Done Household",
        },
        focus: "unified",
        features: openFeatures,
        journeyActive: true,
      }),
    ).toBe(false);
  });

  it("offers resume when dismissed with open required steps", () => {
    expect(
      shouldShowActivationChecklistResume({
        snapshot: emptySnapshot,
        focus: "unified",
        dismissed: true,
      }),
    ).toBe(true);

    expect(
      shouldShowActivationChecklistResume({
        snapshot: emptySnapshot,
        focus: "unified",
        dismissed: false,
      }),
    ).toBe(false);

    // Core done. Bitcoin still open does not offer resume.
    expect(
      shouldShowActivationChecklistResume({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasPortfolio: true,
          hasPortfolioAccount: true,
        },
        focus: "unified",
        dismissed: true,
        journeyActive: false,
      }),
    ).toBe(false);
  });

  it("hides empty chrome while setup is open and fleet is empty", () => {
    expect(
      shouldHideEmptyBridgeChrome({
        activationVisible: true,
        hasFleetData: false,
      }),
    ).toBe(true);

    expect(
      shouldHideEmptyBridgeChrome({
        activationVisible: true,
        hasFleetData: true,
      }),
    ).toBe(false);

    expect(
      shouldHideEmptyBridgeChrome({
        activationVisible: false,
        hasFleetData: false,
      }),
    ).toBe(false);

    // Household overview may still show; investment empty theater stays off.
    expect(
      shouldHideEmptyBridgeChrome({
        activationVisible: true,
        hasFleetData: false,
        hasHouseholdOverview: true,
      }),
    ).toBe(false);
  });

  it("shows setup empty nudge only when checklist closed, incomplete, no data", () => {
    expect(
      shouldShowBridgeSetupEmptyNudge({
        activationChecklistVisible: false,
        setupIncomplete: true,
        hasFleetData: false,
      }),
    ).toBe(true);

    expect(
      shouldShowBridgeSetupEmptyNudge({
        activationChecklistVisible: true,
        setupIncomplete: true,
        hasFleetData: false,
      }),
    ).toBe(false);

    expect(
      shouldShowBridgeSetupEmptyNudge({
        activationChecklistVisible: false,
        setupIncomplete: false,
        hasFleetData: false,
      }),
    ).toBe(false);

    expect(
      shouldShowBridgeSetupEmptyNudge({
        activationChecklistVisible: false,
        setupIncomplete: true,
        hasFleetData: true,
      }),
    ).toBe(false);

    expect(
      shouldShowBridgeSetupEmptyNudge({
        activationChecklistVisible: false,
        setupIncomplete: true,
        hasFleetData: false,
        hasHouseholdOverview: true,
      }),
    ).toBe(false);
  });

  it("filters empty-overview tiles by captain focus", () => {
    expect(bridgeSetupEmptyTileIdsForFocus("unified")).toEqual([
      "bank",
      "depot",
      "accounts",
    ]);
    expect(bridgeSetupEmptyTileIdsForFocus("household")).toEqual([
      "bank",
      "accounts",
    ]);
    expect(bridgeSetupEmptyTileIdsForFocus("portfolio")).toEqual([
      "depot",
      "accounts",
    ]);
    expect(bridgeSetupEmptyTileHref("bank")).toBe("/budget/spend?import=1");
    expect(ACTIVATION_FETCH_HAND_HREF).toBe("/budget/spend?create=1");
    expect(bridgeSetupEmptyTileHref("depot")).toBe("/import");
    expect(bridgeSetupEmptyTileHref("accounts")).toBe("/accounts");
  });

  it("picks the first open product step in list order", () => {
    const model = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        hasHousehold: true,
        hasRealBooking: true,
      },
      focus: "unified",
      householdNameConfirmed: true,
      features: openFeatures,
    });
    // accounts + activity done — broker is the next open core step
    expect(firstOpenActivationStepId(model.steps)).toBe("broker-holdings");
    expect(activationProgressPercent(1, 4)).toBe(25);
    expect(model.bankHint).toBe("connect");
  });

  it("counts every core step from the first visit, so the total never grows", () => {
    const at = (
      patch: Partial<typeof emptySnapshot>,
      skipped?: Record<string, true>,
    ) => {
      const model = buildActivationChecklist({
        snapshot: { ...emptySnapshot, ...patch },
        focus: "unified",
        skipped,
        skipEnabled: true,
        features: openFeatures,
      });
      return [
        model.goalCompleted,
        model.goalTotal,
        model.goalRemaining,
        model.goalPromisesNumber,
      ];
    };
    // Was „Noch 2 Schritte“, then „3 Schritte offen“ after the first one.
    expect(at({})).toEqual([0, 4, 4, true]);
    expect(at({ hasAnyAccount: true, hasCashLinked: true })).toEqual([
      1,
      4,
      3,
      false,
    ]);
    // „Später“ leaves less to do, but nothing more is done.
    expect(at({}, { "setup-accounts": true })).toEqual([0, 4, 3, true]);
  });

  it("keeps Depot and Budget open when the number steps are put off (no dead end)", () => {
    // Audit (2026-12-21): the card once said „Fertig eingerichtet“ here.
    const putOff = buildActivationChecklist({
      snapshot: { ...emptySnapshot, hasAnyAccount: true },
      focus: "unified",
      skipped: { "fetch-activity": true },
      skipEnabled: true,
      features: openFeatures,
    });
    expect(firstOpenActivationStepId(putOff.steps)).toBe("broker-holdings");
    expect(putOff.hasOpenSteps).toBe(true);
  });

  it("nothing is open once every step is put off; a real book keeps the rest open", () => {
    const allPutOff = buildActivationChecklist({
      snapshot: { ...emptySnapshot, hasAnyAccount: true },
      focus: "unified",
      skipped: {
        "fetch-activity": true,
        "broker-holdings": true,
        "plan-budget": true,
      },
      skipEnabled: true,
      features: openFeatures,
    });
    expect(allPutOff.hasOpenSteps).toBe(false);

    const booked = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        hasRealBooking: true,
      },
      focus: "unified",
      features: openFeatures,
    });
    expect(booked.hasOpenSteps).toBe(true);
  });

  it("offers bank only after a real book, and not for an empty account", () => {
    expect(activationBankHintFor(emptySnapshot, openFeatures)).toBeNull();
    // A named account is not a book. Pass a variable so the extra field
    // stays out of the hint's narrow snapshot type.
    const emptyAccount = { ...emptySnapshot, hasAnyAccount: true };
    expect(activationBankHintFor(emptyAccount, openFeatures)).toBeNull();
    expect(
      activationBankHintFor(
        { ...emptySnapshot, hasRealBooking: true },
        DEFAULT_ACTIVATION_FEATURE_ACCESS,
      ),
    ).toBe("upgrade");
    expect(
      activationBankHintFor(
        { ...emptySnapshot, hasCashLinked: true },
        openFeatures,
      ),
    ).toBe("connect");
    expect(
      activationBankHintFor(
        {
          ...emptySnapshot,
          hasRealBooking: true,
          hasOpenBankingConnected: true,
        },
        openFeatures,
      ),
    ).toBeNull();
  });

  it("counts only core steps; invite and Bitcoin stay optional", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "unified",
      features: openFeatures,
    });
    expect(firstOpenActivationStepId(model.steps)).toBe("setup-accounts");
    expect(model.requiredSteps).toHaveLength(4);
    expect(model.optionalSteps.map((s) => s.id)).toEqual([
      "btc-watch",
      "invite-family",
    ]);
    expect(model.roadmapSteps).toHaveLength(0);
    expect(model.total).toBe(4);
    expect(model.steps).toHaveLength(6);
    expect(model.completed).toBe(0);
    expect(model.steps.map((s) => s.id)).not.toContain("household-name");
    expect(model.steps.map((s) => s.id)).toEqual([
      "setup-accounts",
      "fetch-activity",
      "broker-holdings",
      "plan-budget",
      "btc-watch",
      "invite-family",
    ]);
    expect(model.steps.find((s) => s.id === "invite-family")?.tier).toBe(
      "optional",
    );
    expect(model.steps.find((s) => s.id === "btc-watch")?.tier).toBe(
      "optional",
    );

    const allActionableDone = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        hasPortfolio: true,
        hasPortfolioAccount: true,
        hasRealBooking: true,
        hasBudgetPlan: true,
      },
      focus: "unified",
      features: openFeatures,
    });
    expect(allActionableDone.completed).toBe(4);
    expect(allActionableDone.total).toBe(4);
    expect(allActionableDone.allResolved).toBe(true);
    expect(
      allActionableDone.steps.find((s) => s.id === "btc-watch")?.status,
    ).toBe("todo");
  });

  it("exposes setup deep-link and nav entry while incomplete", () => {
    expect(BRIDGE_SETUP_HREF).toBe("/bridge?setup=1");
    expect(
      shouldShowSetupNavEntry({
        snapshot: emptySnapshot,
        focus: "unified",
        features: openFeatures,
      }),
    ).toBe(true);
    // Ring hides when only Bitcoin remains.
    expect(
      shouldShowSetupNavEntry({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasPortfolio: true,
          hasPortfolioAccount: true,
          hasFamilyMember: true,
          householdName: "Done Household",
          hasBtcWatchConnected: false,
        },
        focus: "unified",
        features: openFeatures,
      }),
    ).toBe(false);
    expect(
      shouldShowSetupNavEntry({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasHousehold: true,
          hasCashLinked: true,
          hasPortfolio: true,
          hasPortfolioAccount: true,
          hasBtcWatchConnected: true,
          hasOpenBankingConnected: true,
          hasOpenBankingMapped: true,
          hasOpenBankingSynced: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasFamilyMember: true,
          householdName: "Done Household",
        },
        focus: "unified",
        features: openFeatures,
      }),
    ).toBe(false);
  });

  it("treats unskipped steps as todo again when building the model", () => {
    // Skip only applies when the step is not already done from data.
    const withSkip = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      skipped: { "setup-accounts": true },
      skipEnabled: true,
      features: openFeatures,
    });
    expect(withSkip.steps.find((s) => s.id === "setup-accounts")?.status).toBe(
      "skipped",
    );

    const withoutSkip = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      skipped: {},
      skipEnabled: true,
      features: openFeatures,
    });
    expect(
      withoutSkip.steps.find((s) => s.id === "setup-accounts")?.status,
    ).toBe("todo");
  });

  it("honors a skip by default and ignores it when skip is turned off", () => {
    const honored = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      skipped: { "setup-accounts": true },
      features: openFeatures,
    });
    expect(honored.steps.find((s) => s.id === "setup-accounts")?.status).toBe(
      "skipped",
    );

    const ignored = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "household",
      skipped: { "setup-accounts": true },
      skipEnabled: false,
      features: openFeatures,
    });
    expect(ignored.steps.find((s) => s.id === "setup-accounts")?.status).toBe(
      "todo",
    );
  });

  it("locks invite on free plan and keeps Demnächst in the equal-weight list", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "unified",
      features: {
        household_invites: false,
        bank_open_banking: false,
        openBankingLive: false,
        planId: "saas_free",
      },
    });
    const invite = model.steps.find((s) => s.id === "invite-family");
    expect(invite?.status).toBe("plan_locked");
    expect(invite?.planLock?.highlightPlan).toBe("saas_family");
    expect(invite?.href).toContain("plan=family");
    expect(invite?.href).toContain("source=setup_invite_family");
    expect(invite?.tier).toBe("optional");
    const inviteLock = invite?.planLock;
    if (!inviteLock) throw new Error("invite plan lock missing");
    expect(activationUnlockPlanBadge(inviteLock)).toBe("family");
    expect(model.total).toBe(4);
    expect(model.steps).toHaveLength(6);
    expect(model.steps.map((s) => s.id)).not.toContain("open-banking");
    expect(model.steps.map((s) => s.id)).toEqual([
      "setup-accounts",
      "fetch-activity",
      "broker-holdings",
      "plan-budget",
      "btc-watch",
      "invite-family",
    ]);
    expect(model.steps.map((s) => s.id)).not.toContain("household-name");
    expect(activationCurrentPlanBadge("saas_free")).toBe("free");
    expect(activationCurrentPlanBadge("saas_pro")).toBe("solo");
    expect(activationCurrentPlanBadge(null)).toBe("free");
    expect(
      resolveActivationPlanLock("invite-family", {
        household_invites: false,
        bank_open_banking: true,
      })?.checkoutSource,
    ).toBe("setup_invite_family");
    expect(
      buildActivationUpgradeHref({
        feature: "household_invites",
        highlightPlan: "saas_family",
        checkoutSource: "setup_invite_family",
      }),
    ).toBe("/settings/billing?plan=family&source=setup_invite_family");
  });

  it("keeps bank on the activity step with a Solo pill when the plan lacks it", () => {
    const model = buildActivationChecklist({
      snapshot: emptySnapshot,
      focus: "unified",
      features: {
        household_invites: true,
        bank_open_banking: false,
        openBankingLive: true,
      },
    });
    const activity = model.steps.find((s) => s.id === "fetch-activity");
    expect(activity?.status).toBe("todo");
    expect(activity?.activityPrimary).toBe("import");
    expect(activity?.activityBankLocked).toBe(true);
    expect(activity?.href).toBe("/budget/spend?import=1");
    expect(model.steps.map((s) => s.id)).not.toContain("open-banking");
  });

  it("reaches complete on Free + Alles when countable steps are done", () => {
    const model = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasAnyAccount: true,
        hasRealBooking: true,
        hasPortfolio: true,
        hasInvestmentAccount: true,
        hasBtcWatchConnected: true,
        hasBudgetPlan: true,
        hasHousehold: true,
        householdName: "Bang's Household",
      },
      focus: "unified",
      features: {
        household_invites: false,
        bank_open_banking: false,
        openBankingLive: true,
        planId: "saas_free",
      },
    });
    expect(model.steps.map((s) => s.id)).not.toContain("household-name");
    expect(model.steps.find((s) => s.id === "fetch-activity")?.status).toBe(
      "done",
    );
    expect(model.steps.find((s) => s.id === "plan-budget")?.status).toBe(
      "done",
    );
    expect(model.steps.find((s) => s.id === "invite-family")?.status).toBe(
      "plan_locked",
    );
    expect(model.steps.map((s) => s.id)).not.toContain("open-banking");
    expect(model.optionalSteps.map((s) => s.id).sort()).toEqual([
      "btc-watch",
      "invite-family",
    ]);
    expect(model.total).toBe(4);
    expect(model.completed).toBe(4);
    expect(model.allResolved).toBe(true);
    expect(model.hasOpenSteps).toBe(false);
    expect(
      shouldShowActivationChecklist({
        snapshot: {
          ...emptySnapshot,
          hasAnyAccount: true,
          hasRealBooking: true,
          hasPortfolio: true,
          hasInvestmentAccount: true,
          hasBudgetPlan: true,
          hasBtcWatchConnected: true,
        },
        focus: "unified",
        features: {
          household_invites: false,
          bank_open_banking: false,
          openBankingLive: true,
          planId: "saas_free",
        },
      }),
    ).toBe(false);
  });

  it("does not tick statements from a plan or from hasHousehold alone", () => {
    const planned = buildActivationChecklist({
      snapshot: {
        ...emptySnapshot,
        hasHousehold: true,
        hasBudgetPlan: true,
        hasRealBooking: false,
      },
      focus: "household",
      features: openFeatures,
    });
    expect(planned.steps.find((s) => s.id === "fetch-activity")?.status).toBe(
      "todo",
    );
    expect(planned.steps.find((s) => s.id === "plan-budget")?.status).toBe(
      "done",
    );
  });

  it("ignores a legacy household-name flag and stores the saved name", () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
          store.set(key, value);
        },
        removeItem: (key: string) => {
          store.delete(key);
        },
      },
      dispatchEvent: () => true,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    });

    setActivationStorageUserId("user-name");
    const key = `${BRIDGE_ACTIVATION_HOUSEHOLD_NAME_KEY}.user-name`;
    store.set(key, "1");
    expect(getActivationClientState().confirmedHouseholdName).toBeNull();
    expect(getActivationClientState().householdNameConfirmed).toBe(false);

    confirmActivationHouseholdName("Familie Müller");
    expect(store.get(key)).toBe("Familie Müller");
    expect(getActivationClientState().confirmedHouseholdName).toBe(
      "Familie Müller",
    );

    confirmActivationHouseholdName("");
    expect(store.has(key)).toBe(false);
    setActivationStorageUserId(null);
    vi.unstubAllGlobals();
  });

  it("offers resume after dismiss while any product step remains", () => {
    const coreDone = {
      ...emptySnapshot,
      hasAnyAccount: true,
      hasHousehold: true,
      hasCashLinked: true,
      hasPortfolio: true,
      hasPortfolioAccount: true,
    };

    expect(
      shouldShowActivationChecklistResume({
        snapshot: coreDone,
        focus: "unified",
        dismissed: true,
        journeyActive: false,
      }),
    ).toBe(true);

    expect(
      shouldShowActivationChecklistResume({
        snapshot: {
          ...coreDone,
          hasBtcWatchConnected: true,
          hasOpenBankingConnected: true,
          hasOpenBankingMapped: true,
          hasOpenBankingSynced: true,
          hasRealBooking: true,
          hasBudgetPlan: true,
          hasFamilyMember: true,
          householdName: "Done Household",
        },
        focus: "unified",
        features: openFeatures,
        dismissed: true,
        journeyActive: true,
      }),
    ).toBe(false);
  });
});
