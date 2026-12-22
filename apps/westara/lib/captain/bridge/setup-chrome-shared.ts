/**
 * Pure helpers — when to show Getting started chrome (header / sidebar).
 *
 * Incomplete checklist → always show.
 * Complete → show while within Marketing Ops window after first product entry.
 */

/** Default window (days) when Ops has not saved a number. */
export const DEFAULT_GETTING_STARTED_CHROME_DAYS = 14;

/**
 * Migration 0089 seeded days=100 with updated_by null.
 * That row is not an Ops override.
 */
export const LEGACY_GETTING_STARTED_CHROME_SEED_DAYS = 100;

/** Platform activation settings shape (API + Ops UI). */
export type PlatformActivationSettingsPublic = {
  gettingStartedChromeDays: number;
  updatedAt: string | null;
  updatedBy: string | null;
  source: "db" | "defaults";
};

/** Inclusive clamp for Ops input (0 = incomplete-only; high = nearly always). */
export const GETTING_STARTED_CHROME_DAYS_MIN = 0;
export const GETTING_STARTED_CHROME_DAYS_MAX = 3650;

/**
 * Untouched 0089 seed (100 days, no actor) uses the code default.
 * A row with updatedBy keeps its stored number, including 100.
 */
export function effectiveGettingStartedChromeDays(input: {
  storedDays: unknown;
  updatedBy: string | null | undefined;
}): { gettingStartedChromeDays: number; legacySeed: boolean } {
  const stored = clampGettingStartedChromeDays(input.storedDays);
  const legacySeed =
    (input.updatedBy == null || input.updatedBy === "") &&
    stored === LEGACY_GETTING_STARTED_CHROME_SEED_DAYS;
  return {
    gettingStartedChromeDays: legacySeed
      ? DEFAULT_GETTING_STARTED_CHROME_DAYS
      : stored,
    legacySeed,
  };
}

export function clampGettingStartedChromeDays(value: unknown): number {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseInt(value, 10)
        : Number.NaN;
  if (!Number.isFinite(n)) return DEFAULT_GETTING_STARTED_CHROME_DAYS;
  return Math.min(
    GETTING_STARTED_CHROME_DAYS_MAX,
    Math.max(GETTING_STARTED_CHROME_DAYS_MIN, Math.floor(n)),
  );
}

export type ShouldShowSetupChromeInput = {
  /** Checklist fully done/skipped. */
  allResolved: boolean;
  /**
   * Days after anchor to keep chrome when complete.
   * 0 = only while incomplete.
   */
  windowDays: number;
  /**
   * First product entry anchor (prefer onboardingCompletedAt, else account created).
   * ISO string or Date. Null → no time window (incomplete-only when resolved).
   */
  anchorAt: string | Date | null | undefined;
  now?: Date;
};

/**
 * Header / sidebar beacon visibility.
 */
export function shouldShowSetupChrome(
  input: ShouldShowSetupChromeInput,
): boolean {
  if (!input.allResolved) return true;

  const days = clampGettingStartedChromeDays(input.windowDays);
  if (days <= 0) return false;

  const anchorRaw = input.anchorAt;
  if (anchorRaw == null || anchorRaw === "") return false;

  const anchorMs =
    anchorRaw instanceof Date
      ? anchorRaw.getTime()
      : Date.parse(String(anchorRaw));
  if (!Number.isFinite(anchorMs)) return false;

  const nowMs = (input.now ?? new Date()).getTime();
  const windowMs = days * 24 * 60 * 60 * 1000;
  return nowMs - anchorMs <= windowMs;
}

/** Progress ring display model for the CaptainsBar beacon. */
export type SetupChromeRingModel = {
  /** 0–1 completed fraction for the arc. */
  ratio: number;
  /** Steps left (0 when resolved or all counted complete). */
  remaining: number;
  /** True when checklist has no open todos (or empty list). */
  complete: boolean;
};

export type SetupChromeRingModelInput = {
  completed: number;
  total: number;
  /**
   * When true (no open product todos), show check + full ring even if
   * coming_soon rows keep total > completed.
   */
  allResolved?: boolean;
};

/**
 * Ring fill = completed/total (all list steps, incl. Demnächst).
 * Center = remaining, or check when `allResolved`.
 */
export function setupChromeRingModel(
  completedOrInput: number | SetupChromeRingModelInput,
  totalArg?: number,
): SetupChromeRingModel {
  const input: SetupChromeRingModelInput =
    typeof completedOrInput === "object"
      ? completedOrInput
      : { completed: completedOrInput, total: totalArg ?? 0 };

  const t = Math.max(0, Math.floor(input.total));
  const c = Math.min(t, Math.max(0, Math.floor(input.completed)));
  if (t <= 0) {
    return { ratio: 0, remaining: 0, complete: true };
  }
  if (input.allResolved) {
    return { ratio: 1, remaining: 0, complete: true };
  }
  return {
    ratio: Math.min(1, Math.max(0, c / t)),
    remaining: t - c,
    complete: c >= t,
  };
}
