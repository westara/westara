/**
 * Pure Marketing Ops activation funnel models.
 * Booleans only — no balances, PII, or encrypted secrets.
 */

/** Setup steps Marketing can track from derived product flags. */
export const ACTIVATION_STAT_STEP_IDS = [
  "setup-accounts",
  "fetch-activity",
  "plan-budget",
  "broker-holdings",
  "invite-family",
  "btc-watch",
] as const;

export type ActivationStatStepId = (typeof ACTIVATION_STAT_STEP_IDS)[number];

export const ACTIVATION_STAT_STEP_LABELS: Record<
  ActivationStatStepId,
  { en: string; de: string }
> = {
  "setup-accounts": {
    en: "Set up accounts",
    de: "Konten anlegen",
  },
  "fetch-activity": {
    en: "Bring in bookings",
    de: "Buchungen holen",
  },
  "plan-budget": {
    en: "Plan a budget",
    de: "Budget planen",
  },
  "broker-holdings": {
    en: "Add a depot",
    de: "Depot hinzufügen",
  },
  "invite-family": {
    en: "Invite people",
    de: "Personen einladen",
  },
  "btc-watch": {
    en: "Watch a Bitcoin wallet",
    de: "Bitcoin-Wallet beobachten",
  },
};

export type ActivationStepCount = {
  stepId: ActivationStatStepId;
  /** Tenants in cohort who completed this step (derived flag true). */
  completed: number;
  /** completed / cohortTotal (0–1). */
  rate: number;
};

export type ActivationPlanSlice = {
  planId: string;
  /** Tenants in cohort on this plan. */
  tenants: number;
  /** Core Einrichten steps done for that captain's focus. */
  fullyActivated: number;
};

export type ActivationFocusSlice = {
  focus: string;
  tenants: number;
  coreComplete: number;
  completedByDay1: number;
  completedByDay7: number;
};

export type ActivationFunnel = {
  cardSeen: number;
  completed: number;
  dismissedBeforeCore: number;
  reopened: number;
};

/** Tenants who clicked that step's next-step button. One count per captain. */
export type ActivationCtaClick = {
  stepId: string;
  tenants: number;
};

export type ActivationStatsSnapshot = {
  /** Cohort window in days (signup / profile created). */
  cohortDays: number;
  /** ISO timestamp when the query ran. */
  asOf: string;
  /** Real tenants in cohort (fixtures excluded). */
  cohortTotal: number;
  /** Onboarding wizard completed. */
  onboardingCompleted: number;
  /** Core steps done for the captain's focus. Invite and Bitcoin do not count. */
  fullyActivated: number;
  steps: ActivationStepCount[];
  byPlan: ActivationPlanSlice[];
  byFocus: ActivationFocusSlice[];
  funnel: ActivationFunnel;
  /** Next-step button clicks, per step. Aggregate only. */
  ctaClicks: ActivationCtaClick[];
  /**
   * Free-plan tenants still missing invite (proxy for plan-lock friction).
   * Not PII — aggregate only.
   */
  freeMissingInvite: number;
};

export type ActivationTenantFlags = {
  /** At least one active account shell (containers step). */
  hasAccounts: boolean;
  /** Real booking imported or synced. */
  hasBank: boolean;
  /** Any budget row with planned above zero. */
  hasBudget?: boolean;
  hasBroker: boolean;
  hasInvite: boolean;
  hasBtcWatch: boolean;
  onboardingCompleted: boolean;
  planId: string;
  focus?: "household" | "portfolio" | "unified";
  /** Profile created. ISO. Used for day-1 and day-7. */
  createdAt?: string | null;
  /** First time core steps were done. ISO. */
  coreCompletedAt?: string | null;
  dismissed?: boolean;
  cardSeen?: boolean;
  ctaSteps?: string[];
  reopenCount?: number;
};

const DAY_MS = 24 * 60 * 60 * 1000;

function completedWithinDays(
  createdAt: string | null | undefined,
  completedAt: string | null | undefined,
  days: number,
): boolean {
  if (!createdAt || !completedAt) return false;
  const start = Date.parse(createdAt);
  const done = Date.parse(completedAt);
  if (!Number.isFinite(start) || !Number.isFinite(done)) return false;
  const delta = done - start;
  return delta >= 0 && delta <= days * DAY_MS;
}

/** Core path for the captain's focus. Optional invite and Bitcoin never count. */
export function isActivationCoreComplete(
  flags: ActivationTenantFlags,
): boolean {
  const budget = flags.hasBudget ?? false;
  if (flags.focus === "household") {
    return flags.hasAccounts && flags.hasBank && budget;
  }
  if (flags.focus === "portfolio") {
    return flags.hasAccounts && flags.hasBroker && flags.hasBank;
  }
  return flags.hasAccounts && flags.hasBank && flags.hasBroker && budget;
}

export function activationStepRate(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(1, Math.max(0, completed / total));
}

/** @deprecated Name kept for the panel. Means core setup, not invite or Bitcoin. */
export function isActivationFullyDone(flags: ActivationTenantFlags): boolean {
  return isActivationCoreComplete(flags);
}

/**
 * Pure reduce of per-tenant flags → Marketing funnel snapshot.
 * Input must already exclude fixtures and apply cohort filter.
 */
export function buildActivationStatsSnapshot(input: {
  cohortDays: number;
  asOf?: Date;
  rows: ActivationTenantFlags[];
}): ActivationStatsSnapshot {
  const asOf = (input.asOf ?? new Date()).toISOString();
  const rows = input.rows;
  const cohortTotal = rows.length;

  let onboardingCompleted = 0;
  let fullyActivated = 0;
  let freeMissingInvite = 0;

  const stepCompleted: Record<ActivationStatStepId, number> = {
    "setup-accounts": 0,
    "fetch-activity": 0,
    "plan-budget": 0,
    "broker-holdings": 0,
    "invite-family": 0,
    "btc-watch": 0,
  };

  const planMap = new Map<
    string,
    { tenants: number; fullyActivated: number }
  >();
  const focusMap = new Map<string, ActivationFocusSlice>();
  let cardSeen = 0;
  let dismissedBeforeCore = 0;
  let reopened = 0;
  const ctaCounts = new Map<string, number>();

  for (const row of rows) {
    if (row.onboardingCompleted) onboardingCompleted += 1;
    if (row.hasAccounts) stepCompleted["setup-accounts"] += 1;
    if (row.hasBank) stepCompleted["fetch-activity"] += 1;
    if (row.hasBudget) stepCompleted["plan-budget"] += 1;
    if (row.hasBroker) stepCompleted["broker-holdings"] += 1;
    if (row.hasInvite) stepCompleted["invite-family"] += 1;
    if (row.hasBtcWatch) stepCompleted["btc-watch"] += 1;

    const full = isActivationFullyDone(row);
    if (full) fullyActivated += 1;
    const focus = row.focus ?? "unified";
    const focusSlice = focusMap.get(focus) ?? {
      focus,
      tenants: 0,
      coreComplete: 0,
      completedByDay1: 0,
      completedByDay7: 0,
    };
    focusSlice.tenants += 1;
    if (full) {
      focusSlice.coreComplete += 1;
      if (completedWithinDays(row.createdAt, row.coreCompletedAt, 1)) {
        focusSlice.completedByDay1 += 1;
      }
      if (completedWithinDays(row.createdAt, row.coreCompletedAt, 7)) {
        focusSlice.completedByDay7 += 1;
      }
    }
    focusMap.set(focus, focusSlice);
    if (row.cardSeen) cardSeen += 1;
    if (row.dismissed && !full) dismissedBeforeCore += 1;
    if ((row.reopenCount ?? 0) > 0) reopened += 1;
    for (const stepId of row.ctaSteps ?? []) {
      if (!stepId) continue;
      ctaCounts.set(stepId, (ctaCounts.get(stepId) ?? 0) + 1);
    }

    const planId = row.planId.trim() || "unknown";
    const slice = planMap.get(planId) ?? { tenants: 0, fullyActivated: 0 };
    slice.tenants += 1;
    if (full) slice.fullyActivated += 1;
    planMap.set(planId, slice);

    if ((planId === "saas_free" || planId === "free") && !row.hasInvite) {
      freeMissingInvite += 1;
    }
  }

  const steps: ActivationStepCount[] = ACTIVATION_STAT_STEP_IDS.map(
    (stepId) => ({
      stepId,
      completed: stepCompleted[stepId],
      rate: activationStepRate(stepCompleted[stepId], cohortTotal),
    }),
  );

  const byPlan: ActivationPlanSlice[] = [...planMap.entries()]
    .map(([planId, v]) => ({
      planId,
      tenants: v.tenants,
      fullyActivated: v.fullyActivated,
    }))
    .sort((a, b) => b.tenants - a.tenants);

  return {
    cohortDays: input.cohortDays,
    asOf,
    cohortTotal,
    onboardingCompleted,
    fullyActivated,
    steps,
    byPlan,
    freeMissingInvite,
    byFocus: [...focusMap.values()].sort((a, b) => b.tenants - a.tenants),
    funnel: {
      cardSeen,
      completed: fullyActivated,
      dismissedBeforeCore,
      reopened,
    },
    ctaClicks: [...ctaCounts.entries()]
      .map(([stepId, tenants]) => ({ stepId, tenants }))
      .sort(
        (a, b) => b.tenants - a.tenants || a.stepId.localeCompare(b.stepId),
      ),
  };
}

export const DEFAULT_ACTIVATION_STATS_COHORT_DAYS = 30;
export const ACTIVATION_STATS_COHORT_DAYS_MIN = 7;
export const ACTIVATION_STATS_COHORT_DAYS_MAX = 365;

export function clampActivationStatsCohortDays(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : Number.NaN;
  if (!Number.isFinite(n)) return DEFAULT_ACTIVATION_STATS_COHORT_DAYS;
  return Math.min(
    ACTIVATION_STATS_COHORT_DAYS_MAX,
    Math.max(ACTIVATION_STATS_COHORT_DAYS_MIN, Math.floor(n)),
  );
}
