/** Pure progress helpers — goal gradient and focus-aware completeness. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthOnboardingSnapshot } from "@/lib/captain/core/family-wealth-onboarding-shared";

export type GoalGradientOptions = {
  /** Minimum visible percent when raw value is zero (default 8). */
  minFloor?: number;
  /** Starting percent for flows where the user already committed (e.g. onboarding). */
  headStart?: number;
};

/**
 * Softens empty or early progress bars so captains never see a harsh 0%.
 * Does not inflate values that are already above the floor/head start.
 */
export function applyGoalGradient(
  value: number,
  opts?: GoalGradientOptions,
): number {
  const floor = opts?.minFloor ?? 8;
  const head = opts?.headStart ?? 0;
  const raw = Math.min(100, Math.max(0, value));
  const boosted = Math.max(raw, head);
  if (boosted <= 0 && head > 0) return head;
  if (boosted <= 0) return floor;
  return Math.min(100, Math.max(floor, boosted));
}

export type TrackingPillarId =
  | "spending"
  | "cash"
  | "actuals"
  | "portfolio"
  | "fleet"
  | "recent-activity";

export type TrackingPillar = {
  id: TrackingPillarId;
  done: boolean;
};

export type TrackingCompleteness = {
  completed: number;
  total: number;
  percent: number;
  pillars: TrackingPillar[];
};

export function pillarsForFocus(focus: CaptainFocus): TrackingPillarId[] {
  if (focus === "household") {
    return ["spending", "cash", "actuals"];
  }
  if (focus === "portfolio") {
    return ["portfolio", "fleet", "recent-activity"];
  }
  return [
    "spending",
    "cash",
    "actuals",
    "portfolio",
    "fleet",
    "recent-activity",
  ];
}

function pillarDone(
  id: TrackingPillarId,
  snapshot: FamilyWealthOnboardingSnapshot,
): boolean {
  switch (id) {
    case "spending":
      return snapshot.hasHousehold;
    case "cash":
      return snapshot.hasCashLinked;
    case "actuals":
      return snapshot.hasRecentActuals;
    case "portfolio":
      return snapshot.hasPortfolio;
    case "fleet":
      return snapshot.hasFleetPositions;
    case "recent-activity":
      return snapshot.hasRecentActivity;
    default:
      return false;
  }
}

/** Focus-aware tracking completeness — pillar sets differ by captain focus. */
export function buildTrackingCompleteness(
  snapshot: FamilyWealthOnboardingSnapshot,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): TrackingCompleteness {
  const pillars = pillarsForFocus(focus).map((id) => ({
    id,
    done: pillarDone(id, snapshot),
  }));
  const completed = pillars.filter((pillar) => pillar.done).length;
  const total = pillars.length;
  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

  return { completed, total, percent, pillars };
}

/** Priority order for the single next-step hint on Bridge tracking strip. */
export function trackingPillarPriority(
  focus: CaptainFocus,
): TrackingPillarId[] {
  if (focus === "household") {
    return ["spending", "cash", "actuals"];
  }
  if (focus === "portfolio") {
    return ["portfolio", "fleet", "recent-activity"];
  }
  return [
    "spending",
    "cash",
    "actuals",
    "portfolio",
    "fleet",
    "recent-activity",
  ];
}

/** Show next-step hint once the captain has meaningful progress — scales with pillar count. */
export function shouldShowTrackingNextHint(
  completed: number,
  total: number,
): boolean {
  if (total <= 2) return false;
  const minCompleted = Math.min(3, total - 1);
  return completed >= minCompleted && completed < total;
}

export function nextIncompleteTrackingPillar(
  snapshot: FamilyWealthOnboardingSnapshot,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): TrackingPillarId | null {
  const completeness = buildTrackingCompleteness(snapshot, focus);
  const done = new Set(
    completeness.pillars
      .filter((pillar) => pillar.done)
      .map((pillar) => pillar.id),
  );
  for (const id of trackingPillarPriority(focus)) {
    if (!done.has(id)) return id;
  }
  return null;
}

/** Pillars that need any fleet account (cash shell is enough). */
const PILLARS_NEEDING_ANY_ACCOUNT: TrackingPillarId[] = ["cash"];

/**
 * Pillars that need a trade-capable (non-cash) account before log/import capture.
 * Cash-only shells still cannot open equity logbook create successfully for invest CTAs.
 */
const PILLARS_NEEDING_PORTFOLIO_ACCOUNT: TrackingPillarId[] = [
  "portfolio",
  "fleet",
  "recent-activity",
];

export const TRACKING_ACCOUNTS_HREF = "/accounts";

export type TrackingAccountsReason = "any" | "portfolio";

export type TrackingNextStep =
  | {
      kind: "accounts";
      href: typeof TRACKING_ACCOUNTS_HREF;
      reason: TrackingAccountsReason;
    }
  | { kind: "pillar"; pillar: TrackingPillarId; href: string };

/** Next Bridge tracking hint — routes to Accounts when prerequisites are missing. */
export function resolveTrackingNextStep(
  snapshot: FamilyWealthOnboardingSnapshot,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): TrackingNextStep | null {
  const pillar = nextIncompleteTrackingPillar(snapshot, focus);
  if (!pillar) return null;

  if (
    PILLARS_NEEDING_PORTFOLIO_ACCOUNT.includes(pillar) &&
    !snapshot.hasPortfolioAccount
  ) {
    return {
      kind: "accounts",
      href: TRACKING_ACCOUNTS_HREF,
      reason: "portfolio",
    };
  }

  if (PILLARS_NEEDING_ANY_ACCOUNT.includes(pillar) && !snapshot.hasAnyAccount) {
    return { kind: "accounts", href: TRACKING_ACCOUNTS_HREF, reason: "any" };
  }

  return {
    kind: "pillar",
    pillar,
    href: trackingPillarHref(pillar, snapshot),
  };
}

export function trackingPillarHref(
  pillar: TrackingPillarId,
  snapshot: Pick<
    FamilyWealthOnboardingSnapshot,
    "year" | "month" | "hasPortfolioAccount"
  >,
): string {
  switch (pillar) {
    case "spending":
    case "actuals":
      return `/budget/spend?year=${snapshot.year}&month=${snapshot.month}`;
    case "cash":
      return "/fleet?view=cash";
    case "portfolio":
      return "/import";
    case "fleet":
      return "/fleet";
    case "recent-activity":
      return snapshot.hasPortfolioAccount
        ? "/log?create=1"
        : TRACKING_ACCOUNTS_HREF;
    default:
      return "/bridge";
  }
}
