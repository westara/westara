/** Pure Bridge activation checklist — pick-any setup actions (list order is a suggestion only). */

import {
  bankAisConnectHref,
  bankAisMapHref,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { activationStepIsDone } from "@/lib/captain/bridge/bridge-activation-step-done-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import {
  emptyTrackingSnapshotFields,
  FAMILY_WEALTH_ACCOUNTS_HREF,
  type FamilyWealthOnboardingSnapshot,
  resolveInvestCaptureHref,
} from "@/lib/captain/core/family-wealth-onboarding-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

/**
 * Deep-link into Overview Getting started (resume accordion + scroll).
 * Sidebar + command palette use this — keeps setup in-app.
 */
export const BRIDGE_SETUP_HREF = "/bridge?setup=1";

/**
 * Per-step Später. One quiet action on the expanded step.
 * A skip counts toward n/m and stays restorable.
 */
export const ACTIVATION_STEP_SKIP_ENABLED = true;

/** DOM id on the activation / Getting started section for scroll-into-view. */
export const BRIDGE_SETUP_SECTION_ID = "bridge-getting-started";

/**
 * Dispatched when the header ring opens setup (even if already on /bridge).
 * Checklist listens so same-route clicks still show the panel.
 */
export const BRIDGE_SETUP_OPEN_EVENT = "captain-bridge-setup-open";

/**
 * Dismiss key base (v5) — containers first, then data, OB, BTC, invite last.
 * Stored per-user: `${key}.${userId}` after {@link setActivationStorageUserId}.
 * Unscoped legacy keys are never read (avoids cross-account dismiss leaks).
 */
export const BRIDGE_ACTIVATION_DISMISSED_KEY =
  "captain.bridge.activation-checklist.v5.dismissed";

export const BRIDGE_ACTIVATION_SKIPPED_KEY =
  "captain.bridge.activation-checklist.v5.skipped";

/**
 * Set when the captain sees the setup checklist (any open step).
 * Kept for client telemetry / legacy readers — visibility no longer gates
 * invite/BTC behind “required first”.
 */
export const BRIDGE_ACTIVATION_JOURNEY_KEY =
  "captain.bridge.activation-checklist.v5.journey";

export const BRIDGE_ACTIVATION_CHANGE_EVENT =
  "captain-bridge-activation-checklist-change";

/**
 * Day-0 setup steps (list order is a suggestion only — any row is available).
 * Equal-weight product steps + roadmap Open Banking (coming soon — never blocks).
 * `show-cash` removed — cash shells live under setup-accounts / Accounts hub.
 */
export type ActivationStepId =
  | "household-name"
  | "setup-accounts"
  | "connect-bank"
  | "open-banking"
  | "fetch-activity"
  | "plan-budget"
  | "broker-holdings"
  | "invite-family"
  | "btc-watch";

export type ActivationStepTier = "required" | "optional" | "roadmap";

export type ActivationStepStatus =
  | "todo"
  | "done"
  | "skipped"
  | "coming_soon"
  /** Needs a higher plan — skip or upgrade; not Erledigt until done. */
  | "plan_locked";

/** Suggested SaaS plan for upgrade deep links. */
export type ActivationUpgradePlan = "saas_pro" | "saas_family";

export type ActivationStepPlanLock = {
  feature: "household_invites" | "bank_open_banking";
  highlightPlan: ActivationUpgradePlan;
  /** Billing checkout source for /settings/billing */
  checkoutSource: "setup_invite_family" | "setup_open_banking";
};

/**
 * Feature gates for setup (client-safe booleans from entitlements).
 * Defaults assume full access when omitted (sovereign / tests).
 */
export type ActivationFeatureAccess = {
  household_invites: boolean;
  bank_open_banking: boolean;
  /**
   * When false (default), Open Banking stays coming_soon (product not live).
   * When true, gate with bank_open_banking → plan_locked if false.
   */
  openBankingLive?: boolean;
  /**
   * Current plan. The Einrichten pill names the plan that unlocks the step.
   */
  planId?: PlanId | null;
};

/**
 * Flip when Open Banking AIS is product-live in setup.
 * Until then rows stay Demnächst (not plan-locked).
 */
export const OPEN_BANKING_SETUP_LIVE = true;

/**
 * Fail-closed commercial gates when entitlements are unknown or omitted.
 * Prefer explicit features from `getEntitlementsForUser` / setup-progress.
 * Unknown → plan-locked upgrade paths (not primary CTAs for paid features).
 */
export const DEFAULT_ACTIVATION_FEATURE_ACCESS: ActivationFeatureAccess = {
  household_invites: false,
  bank_open_banking: false,
  openBankingLive: OPEN_BANKING_SETUP_LIVE,
};

/** Full feature access — tests, sovereign, or known-open plans only. */
export const FULL_ACTIVATION_FEATURE_ACCESS: ActivationFeatureAccess = {
  household_invites: true,
  bank_open_banking: true,
  openBankingLive: OPEN_BANKING_SETUP_LIVE,
};

export type ActivationChecklistStep = {
  id: ActivationStepId;
  tier: ActivationStepTier;
  status: ActivationStepStatus;
  /** Primary action href. Plan-locked → upgrade href. */
  href: string;
  /**
   * Optional secondary action (e.g. log a trade when import is primary).
   * UI-only — never required for progress.
   */
  secondaryHref?: string;
  /** Set when status is plan_locked. */
  planLock?: ActivationStepPlanLock;
  /**
   * Buchungen holen only. Which action is the gold button.
   * `import` when the plan cannot connect a bank, or banking is not live.
   */
  activityPrimary?: "bank" | "import";
  /** Solo pill on Bank verbinden. The step itself stays a core todo. */
  activityBankLocked?: boolean;
  /** Hide Bank verbinden when Open Banking is not product-live. */
  activityBankHidden?: boolean;
};

/**
 * Destination for full-row activation link.
 * Todo / plan_locked / done re-open the step surface; household-name stays
 * inline; Demnächst and skipped stay non-navigable.
 */
export function activationStepRowHref(
  step: Pick<ActivationChecklistStep, "id" | "status" | "href">,
): string | null {
  if (step.id === "household-name") return null;
  if (step.status === "coming_soon" || step.status === "skipped") return null;
  if (
    step.status === "todo" ||
    step.status === "plan_locked" ||
    step.status === "done"
  ) {
    return step.href || null;
  }
  return null;
}

/**
 * Einrichten “Bank verbinden” stays on the current page.
 * Connect / Zuweisen / fetch all open via BankAisHost — never a trip to Istwerte.
 */
export function activationStepOpensBankConnect(
  step: Pick<ActivationChecklistStep, "id" | "status">,
): boolean {
  if (step.id !== "fetch-activity" && step.id !== "open-banking") return false;
  return step.status === "todo" || step.status === "plan_locked";
}

export type ActivationChecklistModel = {
  steps: ActivationChecklistStep[];
  /**
   * Product steps (equal weight). Excludes roadmap coming_soon rows.
   * @deprecated Prefer filtering steps by status !== coming_soon.
   */
  requiredSteps: ActivationChecklistStep[];
  /**
   * Plan-locked rows. Shown on the card, excluded from n/m and completion.
   */
  optionalSteps: ActivationChecklistStep[];
  roadmapSteps: ActivationChecklistStep[];
  /** done | skipped among steps that count. plan_locked is out of n/m. */
  completed: number;
  total: number;
  /** No open work left (coming_soon and plan_locked do not block). */
  allResolved: boolean;
  /** Any todo remains. plan_locked does not count as open. */
  hasOpenSteps: boolean;
  /**
   * Quiet bank line after a real book. Not a counted step.
   * `upgrade` for plans without the link. `connect` when the plan includes it.
   */
  bankHint?: "upgrade" | "connect";
  /** Steps the card and the header list. Later chapters stay off until a real book exists. */
  listedSteps: ActivationChecklistStep[];
  /** Open steps in the current chapter. The ring and the sentence use this. */
  goalRemaining: number;
  goalCompleted: number;
  goalTotal: number;
  /** True while the sentence still promises the first real number. */
  goalPromisesNumber: boolean;
  /**
   * No real book yet and a step still open: the card is the page, so it
   * stays up without a close button. Closing it there left the dashboards
   * empty below the greeting (2026-12-22). Optional for older payloads.
   */
  holdsPage?: boolean;
  /**
   * @deprecated Use hasOpenSteps — same value (equal-weight list).
   */
  hasOpenRequired: boolean;
};

export type ActivationClientState = {
  dismissed: boolean;
  skipped: Partial<Record<ActivationStepId, true>>;
  /** True after day-0 checklist was shown with open required steps. */
  journeyActive: boolean;
  /** Captain confirmed/saved the household name step (client). */
  householdNameConfirmed: boolean;
  /**
   * Name saved from the Einrichten field. Legacy `"1"` flags are ignored
   * (they do not prove the captain changed the default).
   */
  confirmedHouseholdName: string | null;
  /** Finish card already shown. Absent until the server prefs load. */
  completionSeen?: boolean;
  /** Server dismiss/finish prefs have loaded for this session. */
  serverPrefsLoaded?: boolean;
  /** Menu, ⌘K, or the ring asked to show the card this visit. */
  forceOpen?: boolean;
};

export function activationStepTier(
  id: ActivationStepId,
  features?: Pick<ActivationFeatureAccess, "openBankingLive">,
): ActivationStepTier {
  if (id === "btc-watch" || id === "invite-family" || id === "household-name") {
    return "optional";
  }
  if (id === "open-banking" && !features?.openBankingLive) return "roadmap";
  return "required";
}

/** Core path for one App-Fokus. One step is usually already done (starter accounts). */
export function activationCoreStepIdsForFocus(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): ActivationStepId[] {
  if (focus === "household") {
    return ["setup-accounts", "fetch-activity", "plan-budget"];
  }
  if (focus === "portfolio") {
    return ["setup-accounts", "broker-holdings", "fetch-activity"];
  }
  return ["setup-accounts", "fetch-activity", "broker-holdings", "plan-budget"];
}

/** Optional rows. Never included in n/m. */
export function activationOptionalStepIdsForFocus(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): ActivationStepId[] {
  if (focus === "household") return ["invite-family"];
  return ["btc-watch", "invite-family"];
}

/**
 * Focus-aware base steps (no household-name).
 *
 * Order: containers → first live data → enrich → share.
 * Haushaltsname is Family-only — inserted before invite when
 * `household_invites` is open (see {@link activationStepIdsForChecklist}).
 * Roadmap = Open Banking only when the live adapter is off — never blocks ring ✓.
 */
export function activationStepIdsForFocus(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): ActivationStepId[] {
  return [
    ...activationCoreStepIdsForFocus(focus),
    ...activationOptionalStepIdsForFocus(focus),
  ];
}

/**
 * Insert household-name immediately before invite-family when Family invites
 * are unlocked. Free/Solo skip the row (default email name is enough).
 */
export function activationStepIdsForChecklist(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
  _features: ActivationFeatureAccess = DEFAULT_ACTIVATION_FEATURE_ACCESS,
): ActivationStepId[] {
  // Household name is asked in the invite flow, not as a checklist row.
  return activationStepIdsForFocus(focus);
}

/**
 * Soft re-open Einrichten after Free/Solo → Family when the household still
 * needs a deliberate name (invites + shared views).
 */
export function shouldSoftReopenSetupForFamilyName(input: {
  /** Prior paint had household_invites. */
  hadHouseholdInvites: boolean;
  /** Current entitlements. */
  hasHouseholdInvites: boolean;
  /** Name already saved / confirmed. */
  householdNameComplete: boolean;
}): boolean {
  if (!input.hasHouseholdInvites) return false;
  if (input.hadHouseholdInvites) return false;
  if (input.householdNameComplete) return false;
  return true;
}

/**
 * Where closing Einrichten leaves the page: the same dashboard and query,
 * without the setup hand-off (`setup`, `from=onboarding`). `/bridge` only
 * redirects now, so replacing to it dropped `?person` (2026-12-21).
 */
export function activationDismissHref(
  pathname: string | null | undefined,
  search: string | null | undefined,
): string {
  const query = new URLSearchParams(search ?? "");
  query.delete("setup");
  if (query.get("from") === "onboarding") query.delete("from");
  const path = pathname?.startsWith("/") ? pathname : "/bridge";
  const qs = query.toString();
  return qs ? `${path}?${qs}` : path;
}

/** Latch live setup-progress facts. Do not spread the lighter payload. */
export function applyLiveSetupProgressToOnboardingSnapshot(
  snapshot: FamilyWealthOnboardingSnapshot,
  live?: Pick<
    FamilyWealthOnboardingSnapshot,
    "hasPortfolio" | "hasImportedSpending" | "hasInvestmentAccount"
  > | null,
): FamilyWealthOnboardingSnapshot {
  const hasPortfolio = Boolean(live?.hasPortfolio) && !snapshot.hasPortfolio;
  const hasImportedSpending =
    Boolean(live?.hasImportedSpending) && !snapshot.hasImportedSpending;
  // The new Depot itself, from the live read: a Giro import is not one,
  // and a Depot added beside a Giro book still ticks (2026-12-21).
  const hasInvestmentAccount =
    live?.hasInvestmentAccount === true &&
    snapshot.hasInvestmentAccount !== true;
  if (!hasPortfolio && !hasImportedSpending && !hasInvestmentAccount) {
    return snapshot;
  }
  return {
    ...snapshot,
    ...(hasPortfolio ? { hasPortfolio: true } : {}),
    ...(hasImportedSpending ? { hasImportedSpending: true } : {}),
    ...(hasInvestmentAccount ? { hasInvestmentAccount: true } : {}),
  };
}

/**
 * Primary CTA targets.
 * Accounts first · spending import · broker import · OB stays on Overview · BTC · invite.
 * Secondary broker action (log trade) is set on the step separately.
 */
function stepHref(
  id: ActivationStepId,
  _snapshot: FamilyWealthOnboardingSnapshot,
): string {
  switch (id) {
    case "household-name":
      // Inline field on the card — stay on Overview setup.
      return BRIDGE_SETUP_HREF;
    case "setup-accounts":
      return FAMILY_WEALTH_ACCOUNTS_HREF;
    case "connect-bank":
    case "fetch-activity":
      // Statement import. Bank verbinden stays on this page (BankAisHost).
      return ACTIVATION_FETCH_IMPORT_HREF;
    case "plan-budget":
      return "/budget";
    case "open-banking":
      // Whole AIS journey stays on Overview — BankAisHost owns the sheets.
      if (!_snapshot.hasOpenBankingConnected) {
        return bankAisConnectHref("setup");
      }
      return bankAisMapHref("setup");
    case "broker-holdings":
      return "/import";
    case "invite-family":
      return "/settings/household";
    case "btc-watch":
      return FAMILY_WEALTH_ACCOUNTS_HREF;
    default:
      return "/bridge";
  }
}

function stepSecondaryHref(
  id: ActivationStepId,
  snapshot: FamilyWealthOnboardingSnapshot,
): string | undefined {
  if (id === "broker-holdings") {
    return resolveInvestCaptureHref(snapshot);
  }
  return undefined;
}

export type BuildActivationChecklistInput = {
  snapshot: FamilyWealthOnboardingSnapshot;
  focus?: CaptainFocus;
  skipped?: Partial<Record<ActivationStepId, true>>;
  /** Client: household name saved/confirmed in Einrichten. */
  householdNameConfirmed?: boolean;
  /** Optimistic household name. Auto defaults do not tick the step. */
  confirmedHouseholdName?: string | null;
  /**
   * Entitlement gates; defaults to fail-closed commercial access
   * (`DEFAULT_ACTIVATION_FEATURE_ACCESS`). Pass `FULL_ACTIVATION_FEATURE_ACCESS`
   * in tests / sovereign when invites & banking should stay open.
   */
  features?: ActivationFeatureAccess;
  /**
   * Honor skipped map. Defaults to {@link ACTIVATION_STEP_SKIP_ENABLED}
   * (currently false — skip UI off). Tests pass `true` to exercise skip.
   */
  skipEnabled?: boolean;
};

/**
 * Pure plan-lock resolution for a step that is not yet done/skipped.
 * Coming-soon product (OB not live) wins over plan lock.
 */
export function resolveActivationPlanLock(
  id: ActivationStepId,
  features: ActivationFeatureAccess = DEFAULT_ACTIVATION_FEATURE_ACCESS,
): ActivationStepPlanLock | null {
  if (id === "invite-family" && !features.household_invites) {
    return {
      feature: "household_invites",
      highlightPlan: "saas_family",
      checkoutSource: "setup_invite_family",
    };
  }
  if (
    id === "open-banking" &&
    features.openBankingLive &&
    !features.bank_open_banking
  ) {
    return {
      feature: "bank_open_banking",
      highlightPlan: "saas_pro",
      checkoutSource: "setup_open_banking",
    };
  }
  return null;
}

/** Plan named on a plan_locked Einrichten pill (the plan that unlocks it). */
export type ActivationUnlockPlanBadge = "solo" | "family";

export function activationUnlockPlanBadge(
  lock: Pick<ActivationStepPlanLock, "highlightPlan">,
): ActivationUnlockPlanBadge {
  return lock.highlightPlan === "saas_family" ? "family" : "solo";
}

/** Current plan for callers that still map planId. Not the Einrichten pill. */
export type ActivationCurrentPlanBadge = "free" | "solo" | "family";

export function activationCurrentPlanBadge(
  planId: PlanId | null | undefined,
): ActivationCurrentPlanBadge {
  if (
    planId === "saas_family" ||
    planId === "sovereign_full" ||
    planId === "sovereign_supporter"
  ) {
    return "family";
  }
  if (planId === "saas_pro") return "solo";
  return "free";
}

/** Core n/m only. Invite and Bitcoin stay optional and never block done. */
export function buildActivationChecklist(
  input: BuildActivationChecklistInput,
): ActivationChecklistModel {
  const focus = input.focus ?? DEFAULT_CAPTAIN_FOCUS;
  const skipped = input.skipped ?? {};
  const features = {
    ...DEFAULT_ACTIVATION_FEATURE_ACCESS,
    ...input.features,
  };
  const ids = activationStepIdsForChecklist(focus, features);
  const doneOptions = {
    confirmedHouseholdName: input.confirmedHouseholdName,
    focus,
  };
  const skipEnabled = input.skipEnabled ?? ACTIVATION_STEP_SKIP_ENABLED;
  const effectiveSkipped = skipEnabled ? skipped : {};

  const steps: ActivationChecklistStep[] = ids.map((id) => {
    const tier = activationStepTier(id, features);
    let status: ActivationStepStatus = "todo";
    let planLock: ActivationStepPlanLock | undefined;
    let href = stepHref(id, input.snapshot);

    if (tier === "roadmap") {
      status = "coming_soon";
    } else {
      const done = activationStepIsDone(id, input.snapshot, doneOptions);
      if (done) {
        status = "done";
      } else if (effectiveSkipped[id]) {
        status = "skipped";
      } else if (tier === "optional") {
        const lock = resolveActivationPlanLock(id, features);
        if (lock) {
          status = "plan_locked";
          planLock = lock;
          href = buildActivationUpgradeHref(lock);
        }
      }
    }

    const secondaryHref =
      status === "todo" ? stepSecondaryHref(id, input.snapshot) : undefined;
    const activity = fetchActivityPresentation(id, status, features);

    return {
      id,
      tier,
      status,
      href,
      ...(secondaryHref ? { secondaryHref } : {}),
      ...(planLock ? { planLock } : {}),
      ...activity,
    };
  });

  const requiredSteps = steps.filter((step) => step.tier === "required");
  const optionalSteps = steps.filter((step) => step.tier === "optional");
  const roadmapSteps = steps.filter((step) => step.tier === "roadmap");
  const completed = requiredSteps.filter(
    (step) => step.status === "done" || step.status === "skipped",
  ).length;
  const hasOpenSteps = requiredSteps.some((step) => step.status === "todo");
  const bankHint = activationBankHintFor(input.snapshot, features);
  const hasRealBook = activationHasRealBook(input.snapshot);
  const numberIds = new Set(activationNumberStepIds(focus));
  const numberStepsResolved = steps
    .filter((step) => step.tier === "required" && numberIds.has(step.id))
    .every((step) => step.status === "done" || step.status === "skipped");
  /**
   * Depot and Budget wait until the first real number. Once the number
   * steps are done or put off („Später“), list everything again, so the
   * card never says „Fertig eingerichtet“ with steps still open (2026-12-21).
   */
  const showAllSteps = hasRealBook || numberStepsResolved;
  const listedSteps = showAllSteps
    ? steps
    : steps.filter(
        (step) => step.tier !== "required" || numberIds.has(step.id),
      );
  const goalSteps = listedSteps.filter((step) => step.tier === "required");
  const goalCompleted = goalSteps.filter(
    (step) => step.status === "done" || step.status === "skipped",
  ).length;
  const goalRemaining = goalSteps.filter(
    (step) => step.status === "todo",
  ).length;

  return {
    steps,
    requiredSteps,
    optionalSteps,
    roadmapSteps,
    completed,
    total: requiredSteps.length,
    allResolved: !hasOpenSteps,
    hasOpenSteps,
    hasOpenRequired: hasOpenSteps,
    ...(bankHint ? { bankHint } : {}),
    listedSteps,
    goalRemaining,
    goalCompleted,
    goalTotal: goalSteps.length,
    // „…dann zeigt die Übersicht deine echten Zahlen“ only while that is next.
    goalPromisesNumber: !showAllSteps,
    holdsPage: !hasRealBook && hasOpenSteps,
  };
}

/** Steps that produce the first real number. Depot and budget wait until then. */
export function activationNumberStepIds(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): ActivationStepId[] {
  if (focus === "portfolio") return ["setup-accounts", "broker-holdings"];
  return ["setup-accounts", "fetch-activity"];
}

export function activationHasRealBook(
  snapshot: Pick<
    FamilyWealthOnboardingSnapshot,
    | "hasCashLinked"
    | "hasImportedSpending"
    | "hasPortfolio"
    | "hasOpenBankingSynced"
  >,
): boolean {
  return (
    Boolean(snapshot.hasCashLinked) ||
    Boolean(snapshot.hasImportedSpending) ||
    Boolean(snapshot.hasPortfolio) ||
    Boolean(snapshot.hasOpenBankingSynced)
  );
}

/**
 * One quiet bank line after a real book exists. Empty shells do not qualify.
 * Hidden once a bank is already connected, and while the live path is off.
 */
export function activationBankHintFor(
  snapshot: Pick<
    FamilyWealthOnboardingSnapshot,
    | "hasCashLinked"
    | "hasImportedSpending"
    | "hasPortfolio"
    | "hasOpenBankingConnected"
    | "hasOpenBankingSynced"
  >,
  features: ActivationFeatureAccess,
): "upgrade" | "connect" | null {
  if (!features.openBankingLive) return null;
  if (snapshot.hasOpenBankingConnected || snapshot.hasOpenBankingSynced) {
    return null;
  }
  const realBook =
    Boolean(snapshot.hasCashLinked) ||
    Boolean(snapshot.hasImportedSpending) ||
    Boolean(snapshot.hasPortfolio);
  if (!realBook) return null;
  return features.bank_open_banking ? "connect" : "upgrade";
}

/**
 * Einrichten counts open required steps with activationStepsRemaining.
 * This is that count for a captain who has not started.
 * Starter shells stay off, so the wizard finish screen has no accounts yet.
 */
export function activationStepsRemainingForFreshFocus(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): number {
  const snapshot: FamilyWealthOnboardingSnapshot = {
    ...emptyTrackingSnapshotFields(),
    hasPortfolio: false,
    hasHousehold: focus !== "portfolio",
    hasAnyAccount: false,
    hasCashLinked: false,
    year: 2026,
    month: 10,
  };
  const model = buildActivationChecklist({ snapshot, focus });
  return model.goalRemaining;
}

function fetchActivityPresentation(
  id: ActivationStepId,
  status: ActivationStepStatus,
  features: ActivationFeatureAccess,
): Pick<
  ActivationChecklistStep,
  "activityPrimary" | "activityBankLocked" | "activityBankHidden"
> {
  if (id !== "fetch-activity" || status !== "todo") return {};
  if (!features.openBankingLive) {
    return { activityPrimary: "import", activityBankHidden: true };
  }
  if (features.bank_open_banking) {
    return { activityPrimary: "bank" };
  }
  return { activityPrimary: "import", activityBankLocked: true };
}

/** Upgrade deep link for a plan-locked setup step. */
export function buildActivationUpgradeHref(
  lock: ActivationStepPlanLock,
): string {
  const plan = lock.highlightPlan === "saas_family" ? "family" : "solo";
  const params = new URLSearchParams({
    plan,
    source: lock.checkoutSource,
  });
  return `/settings/billing?${params.toString()}`;
}

export type ShouldShowActivationChecklistInput = {
  snapshot: FamilyWealthOnboardingSnapshot;
  focus?: CaptainFocus;
  dismissed?: boolean;
  skipped?: Partial<Record<ActivationStepId, true>>;
  householdNameConfirmed?: boolean;
  confirmedHouseholdName?: string | null;
  features?: ActivationFeatureAccess;
  skipEnabled?: boolean;
  /** Finish card already shown on an earlier visit. */
  completionSeen?: boolean;
  /** False until setup-progress returns dismiss and finish prefs. */
  serverPrefsLoaded?: boolean;
  /** This visit asked to see the card again. */
  forceOpen?: boolean;
  /** Kept for callers. Open core steps decide visibility. */
  journeyActive?: boolean;
};

/** True when a core step is still todo. Optional rows do not count. */
export function activationHasOpenSteps(
  input: Pick<
    ShouldShowActivationChecklistInput,
    | "snapshot"
    | "focus"
    | "skipped"
    | "journeyActive"
    | "householdNameConfirmed"
    | "confirmedHouseholdName"
    | "features"
    | "skipEnabled"
  >,
): boolean {
  const model = buildActivationChecklist({
    snapshot: input.snapshot,
    focus: input.focus ?? DEFAULT_CAPTAIN_FOCUS,
    skipped: input.skipped,
    householdNameConfirmed: input.householdNameConfirmed,
    confirmedHouseholdName: input.confirmedHouseholdName,
    features: input.features,
    skipEnabled: input.skipEnabled,
  });
  // journeyActive ignored for visibility — every step is equally open to skip/do.
  void input.journeyActive;
  return !model.allResolved;
}

/**
 * Live card while a core step is open. The finish card shows once, after
 * server prefs load, until the captain has seen it.
 */
export function shouldShowActivationChecklist(
  input: ShouldShowActivationChecklistInput,
): boolean {
  if (input.forceOpen) return true;
  if (input.dismissed) return false;
  if (activationHasOpenSteps(input)) return true;
  if (!input.serverPrefsLoaded) return false;
  return !input.completionSeen;
}

/**
 * Subtle re-entry after dismiss — setup still incomplete.
 *
 * @deprecated Sticky resume under Overview H1 was removed (v1.3.4). Re-entry is
 * header ring + ⌘K only. Kept pure for tests / future surfaces.
 */
export function shouldShowActivationChecklistResume(
  input: ShouldShowActivationChecklistInput,
): boolean {
  if (!input.dismissed) return false;
  return activationHasOpenSteps(input);
}

/** Header beacon while a countable step is still todo. */
export function shouldShowSetupNavEntry(
  input: Pick<
    ShouldShowActivationChecklistInput,
    | "snapshot"
    | "focus"
    | "skipped"
    | "householdNameConfirmed"
    | "confirmedHouseholdName"
    | "features"
  >,
): boolean {
  const model = buildActivationChecklist({
    snapshot: input.snapshot,
    focus: input.focus ?? DEFAULT_CAPTAIN_FOCUS,
    skipped: input.skipped,
    householdNameConfirmed: input.householdNameConfirmed,
    confirmedHouseholdName: input.confirmedHouseholdName,
    features: input.features,
  });
  return !model.allResolved;
}

/**
 * While day-0 setup still has open product steps, hide empty KPI/chart theater
 * (investment empty state). Independent of checklist dismiss — Overview should
 * not push “add investments” as the primary surface mid-setup.
 */
export function shouldHideEmptyBridgeChrome(input: {
  /** True when activation still has a countable todo. */
  activationVisible: boolean;
  hasFleetData: boolean;
  hasHouseholdOverview?: boolean;
}): boolean {
  if (!input.activationVisible) return false;
  if (input.hasHouseholdOverview) return false;
  return !input.hasFleetData;
}

/**
 * Action-tile strip when Einrichten is closed but setup is incomplete and
 * Overview has no real data — direct paths (import / accounts), not empty essay.
 * Full checklist visible → hide (card owns the page).
 */
export function shouldShowBridgeSetupEmptyNudge(input: {
  /** Live checklist accordion is on screen. */
  activationChecklistVisible: boolean;
  /** Any countable todo remains. plan_locked does not count. */
  setupIncomplete: boolean;
  hasFleetData: boolean;
  hasHouseholdOverview?: boolean;
}): boolean {
  if (input.activationChecklistVisible) return false;
  if (!input.setupIncomplete) return false;
  if (input.hasHouseholdOverview) return false;
  return !input.hasFleetData;
}

/** Empty-Overview action tiles (focus-aware). */
export type BridgeSetupEmptyTileId = "bank" | "depot" | "accounts";

/**
 * Focus-aware first-step tiles for empty Overview.
 * Household: bank + accounts. Portfolio: depot + accounts. Unified: all three.
 */
export function bridgeSetupEmptyTileIdsForFocus(
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): BridgeSetupEmptyTileId[] {
  if (focus === "household") return ["bank", "accounts"];
  if (focus === "portfolio") return ["depot", "accounts"];
  return ["bank", "depot", "accounts"];
}

/** Bank statement sheet on Income & expenses. */
export const ACTIVATION_FETCH_IMPORT_HREF = "/budget/spend?import=1";

/** One booking sheet on Income & expenses. Not the list. */
export const ACTIVATION_FETCH_HAND_HREF = "/budget/spend?create=1";

export function bridgeSetupEmptyTileHref(id: BridgeSetupEmptyTileId): string {
  switch (id) {
    case "bank":
      return ACTIVATION_FETCH_IMPORT_HREF;
    case "depot":
      return "/import";
    case "accounts":
      return FAMILY_WEALTH_ACCOUNTS_HREF;
    default:
      return "/bridge";
  }
}

/**
 * First open product step in list order (tests / helpers).
 * Not a required sequence — the card treats every open row equally.
 * Prefer doable todos, then plan_locked. Roadmap/coming_soon never selected.
 */
export function firstOpenActivationStepId(
  steps: ActivationChecklistStep[],
): ActivationStepId | null {
  const todo = steps.find((step) => step.status === "todo");
  if (todo) return todo.id;
  return steps.find((step) => step.status === "plan_locked")?.id ?? null;
}

/** Progress percent for CaptainProgress (resolved / total). */
export function activationProgressPercent(
  completed: number,
  total: number,
): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.round((completed / total) * 100));
}
