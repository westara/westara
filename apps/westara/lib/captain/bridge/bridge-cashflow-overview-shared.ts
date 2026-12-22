/**
 * Client-safe Bridge cashflow overview — household income/spend briefing.
 * Pure numbers only; UI localizes labels via useBridgeCopy.
 * Optional previous-month peer via whisper This · Last toggle.
 *
 * Calendar day / month-closed math prefers the captain profile IANA timezone
 * (default Europe/Berlin) so Vercel UTC does not flip the budget month early.
 * The panel also re-resolves default + pace after hydration with the same zone.
 */

import type { CfoPackCategoryGravity } from "@/lib/captain/ai/cfo-pack-shared";
import type { BridgeCategoryPlanRow } from "@/lib/captain/bridge/bridge-category-plan-shared";
import {
  type BudgetSpendMonth,
  budgetSpendHref,
} from "@/lib/captain/budget/budget-period-shared";
import { spendProgressPct } from "@/lib/captain/budget/budget-shared";
import {
  calendarDatePartsInTimeZone,
  DEFAULT_CAPTAIN_TIMEZONE,
} from "@/lib/captain/profile/timezone-shared";

/** Minimum combined actuals before the panel shows bars (below → calm empty). */
export const BRIDGE_CASHFLOW_MIN_SIGNAL_EUR = 1;

/**
 * Übersicht household fact → Income & expenses for that month.
 * Saldo omits `flow` (the month’s bookings). Einnahmen / Ausgaben set the
 * flow. Top-Ausgabe also sets the category. `person` keeps Me / member scope.
 */
export function bridgeHouseholdActualsHref(input: {
  year: number;
  /** `"all"` opens the calendar year. A number opens that month. */
  month: BudgetSpendMonth;
  flow?: "income" | "expense" | null;
  category?: string | null;
  person?: string | null;
}): string {
  const flow =
    input.flow === "income" || input.flow === "expense" ? input.flow : null;
  const category = input.category?.trim() || null;
  return budgetSpendHref(input.year, input.month, category, flow, input.person);
}

/** Spend % of plan vs calendar elapsed — tolerance bands (percentage points). */
export const BRIDGE_CASHFLOW_PACE_COMFORTABLE_GAP = 15;
export const BRIDGE_CASHFLOW_PACE_TIGHT_GAP = 12;

/** Closed-month “on plan” band — spent within this % of plan counts as on plan. */
export const BRIDGE_CASHFLOW_CLOSED_ON_PLAN_MAX_PCT = 100;
export const BRIDGE_CASHFLOW_CLOSED_UNDER_PLAN_MAX_PCT = 95;

export type BridgeCashflowPaceStatus =
  | "on_track"
  | "comfortable"
  | "tight"
  | "over_plan";

export type BridgeCashflowOverviewStatus = "empty" | "active";

/** Selected instrument period — only two choices on Bridge. */
export type BridgeCashflowPeriodKey = "current" | "previous";

export type BridgeCashflowBarWidths = {
  /** Income bar fill 0–100 relative to max(income, expense, plan). */
  incomePct: number;
  /** Expense bar fill 0–100. */
  expensePct: number;
  /** Plan marker position 0–100 when expense plan exists; null otherwise. */
  planPct: number | null;
};

export type BridgeCashflowOverviewSnapshot = {
  year: number;
  month: number;
  monthLabel: string;
  status: BridgeCashflowOverviewStatus;
  /** True when the calendar month is fully past — pace uses plan outcome only. */
  monthClosed: boolean;
  incomeActual: number;
  expenseActual: number;
  netActual: number;
  incomePlanned: number;
  expensePlanned: number;
  /** Actual spend as % of plan (capped 200); null when no plan. */
  expenseSpentPct: number | null;
  /** Calendar share of the month elapsed (0–100). */
  calendarElapsedPct: number;
  pace: BridgeCashflowPaceStatus | null;
  bars: BridgeCashflowBarWidths;
  actualsHref: string;
  planHref: string;
  /** Leading expense category for this snapshot month (This · Last). */
  topExpenseCategory: string | null;
  topExpenseActual: number | null;
  /**
   * Actuals-parity Top spend mix for this snapshot month.
   * Built from budget rollup rows (transfers excluded).
   */
  spendGravity: CfoPackCategoryGravity[];
  /** Each spending category against its plan, for this snapshot month. */
  categoryPlan?: BridgeCategoryPlanRow[];
  /**
   * Prior calendar month net through the same day-of-month (open month only).
   * Null when unknown or that window has no bookings — omit the whisper.
   */
  priorSameDayNet: number | null;
};

/** Pair for the whisper This · Last toggle. */
export type BridgeCashflowOverviewPair = {
  current: BridgeCashflowOverviewSnapshot;
  /** Null when last month has no signal — hide the toggle. */
  previous: BridgeCashflowOverviewSnapshot | null;
  /** Landing period before any stored preference — always This (live month). */
  defaultPeriod: BridgeCashflowPeriodKey;
  /** IANA zone used for calendar pace (profile). */
  timeZone: string;
};

export type BuildBridgeCashflowOverviewInput = {
  year: number;
  month: number;
  monthLabel: string;
  /** Household budget surface exists (onboarding / shared household). */
  hasHousehold: boolean;
  incomeActual: number | null;
  expenseActual: number | null;
  netActual: number | null;
  incomePlanned: number | null;
  expensePlanned: number | null;
  topExpenseCategory?: string | null;
  topExpenseActual?: number | null;
  spendGravity?: CfoPackCategoryGravity[];
  categoryPlan?: BridgeCategoryPlanRow[];
  /**
   * Prior month net through today's day-of-month. Only meaningful on the
   * open current month; omit/null when thin.
   */
  priorSameDayNet?: number | null;
  /** Reference instant for calendar pace (injectable for tests). */
  now?: Date;
  /** IANA zone for Y/M/D (profile). Defaults to Europe/Berlin when omitted on pair. */
  timeZone?: string | null;
};

export type BuildBridgeCashflowOverviewPairInput = {
  hasHousehold: boolean;
  current: Omit<
    BuildBridgeCashflowOverviewInput,
    "hasHousehold" | "now" | "timeZone"
  >;
  /** Null/undefined when recap has no previous-period snapshot. */
  previous?: Omit<
    BuildBridgeCashflowOverviewInput,
    "hasHousehold" | "now" | "timeZone"
  > | null;
  now?: Date;
  timeZone?: string | null;
};

export const BRIDGE_CASHFLOW_PERIOD_STORAGE_KEY =
  "captain.bridge.cashflow.period";

const BRIDGE_CASHFLOW_PERIOD_CHANGE_EVENT =
  "captain-bridge-cashflow-period-change";

/** In-memory fallback when localStorage is unavailable (private mode / quota). */
let memoryPeriodPreference: string | null = null;

/** Current-month key for scoping period preference (resets each calendar month). */
export function bridgeCashflowPeriodAsOfKey(
  year: number,
  month: number,
): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/**
 * Serialize preference as `period@YYYY-MM`.
 * Unscoped legacy values (`current` / `previous`) are ignored on read so each
 * new month lands on This again.
 */
export function serializeBridgeCashflowPeriodPreference(
  period: BridgeCashflowPeriodKey,
  asOfKey: string,
): string {
  return `${period}@${asOfKey}`;
}

export function parseBridgeCashflowPeriodPreference(
  raw: string | null | undefined,
  asOfKey: string,
): BridgeCashflowPeriodKey | null {
  if (raw == null || raw.length === 0) return null;
  const at = raw.indexOf("@");
  if (at <= 0) {
    // Legacy unscoped — drop so a new month lands on This.
    return null;
  }
  const period = parseBridgeCashflowPeriodKey(raw.slice(0, at));
  const asOf = raw.slice(at + 1);
  if (!period || asOf !== asOfKey) return null;
  return period;
}

function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

/** Finite number or 0 — preserves sign (refunds / signed nets). */
function finiteOrZero(value: number | null | undefined): number {
  if (value == null || !Number.isFinite(value)) return 0;
  return value;
}

/** Non-negative magnitude for bars / plan progress (refunds still count as activity). */
function magnitude(value: number): number {
  return Math.abs(value);
}

function calendarNowParts(
  now: Date,
  timeZone?: string | null,
): { year: number; month: number; day: number } {
  if (timeZone) {
    return calendarDatePartsInTimeZone(timeZone, now);
  }
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/** True only when the calendar month is fully past (not on its last day). */
export function isCalendarMonthClosed(
  year: number,
  month: number,
  now: Date = new Date(),
  timeZone?: string | null,
): boolean {
  const { year: nowYear, month: nowMonth } = calendarNowParts(now, timeZone);
  return nowYear > year || (nowYear === year && nowMonth > month);
}

/** Share of the calendar month elapsed for pace math (0–100). */
export function monthCalendarElapsedPct(
  year: number,
  month: number,
  now: Date = new Date(),
  timeZone?: string | null,
): number {
  const daysInMonth = new Date(year, month, 0).getDate();
  if (daysInMonth <= 0) return 0;

  const {
    year: nowYear,
    month: nowMonth,
    day,
  } = calendarNowParts(now, timeZone);

  if (nowYear > year || (nowYear === year && nowMonth > month)) return 100;
  if (nowYear < year || (nowYear === year && nowMonth < month)) return 0;

  return clampPct((day / daysInMonth) * 100);
}

/**
 * Compare spend-vs-plan progress to calendar elapsed (open month only).
 * Null when there is no expense plan to pace against.
 *
 * Comfortable uses max(absolute gap, 70% of calendar share) so early-month
 * low spend is not stuck on “on track” (absolute −15pp is unreachable on day 1–4).
 */
export function resolveBridgeCashflowPace(params: {
  expenseSpentPct: number | null;
  calendarElapsedPct: number;
}): BridgeCashflowPaceStatus | null {
  const spent = params.expenseSpentPct;
  if (spent == null) return null;

  const cal = clampPct(params.calendarElapsedPct);

  if (spent > 100) return "over_plan";

  // Absolute gap or relative under-pace — whichever is easier to clear early.
  const comfortableCeiling = Math.max(
    0,
    Math.max(cal - BRIDGE_CASHFLOW_PACE_COMFORTABLE_GAP, cal * 0.7),
  );
  if (spent <= comfortableCeiling) return "comfortable";

  if (spent >= cal + BRIDGE_CASHFLOW_PACE_TIGHT_GAP) return "tight";
  return "on_track";
}

/**
 * Recompute calendar elapsed / closed / pace with a clock + optional IANA zone.
 * Prefer the captain profile zone so Vercel UTC and browser-local stay aligned.
 */
export function refineBridgeCashflowSnapshotForNow(
  snap: BridgeCashflowOverviewSnapshot,
  now: Date = new Date(),
  timeZone?: string | null,
): BridgeCashflowOverviewSnapshot {
  const calendarElapsedPct = monthCalendarElapsedPct(
    snap.year,
    snap.month,
    now,
    timeZone,
  );
  const monthClosed = isCalendarMonthClosed(
    snap.year,
    snap.month,
    now,
    timeZone,
  );
  const pace =
    snap.status !== "active"
      ? null
      : monthClosed
        ? resolveBridgeCashflowClosedPace(snap.expenseSpentPct)
        : resolveBridgeCashflowPace({
            expenseSpentPct: snap.expenseSpentPct,
            calendarElapsedPct,
          });

  const priorSameDayNet = monthClosed ? null : snap.priorSameDayNet;

  if (
    pace === snap.pace &&
    monthClosed === snap.monthClosed &&
    calendarElapsedPct === snap.calendarElapsedPct &&
    priorSameDayNet === snap.priorSameDayNet
  ) {
    return snap;
  }

  return {
    ...snap,
    calendarElapsedPct,
    monthClosed,
    pace,
    priorSameDayNet,
  };
}

/**
 * Closed month — plan outcome only (no calendar pace).
 * Maps: under plan → comfortable · on plan → on_track · over → over_plan.
 */
export function resolveBridgeCashflowClosedPace(
  expenseSpentPct: number | null,
): BridgeCashflowPaceStatus | null {
  if (expenseSpentPct == null) return null;
  if (expenseSpentPct > BRIDGE_CASHFLOW_CLOSED_ON_PLAN_MAX_PCT) {
    return "over_plan";
  }
  if (expenseSpentPct <= BRIDGE_CASHFLOW_CLOSED_UNDER_PLAN_MAX_PCT) {
    return "comfortable";
  }
  return "on_track";
}

/** Relative bar widths so income and spend share one scale (magnitudes). */
export function buildBridgeCashflowBarWidths(params: {
  incomeActual: number;
  expenseActual: number;
  expensePlanned: number;
}): BridgeCashflowBarWidths {
  const income = magnitude(params.incomeActual);
  const expense = magnitude(params.expenseActual);
  const planned = magnitude(params.expensePlanned);
  const max = Math.max(income, expense, planned, 1);

  return {
    incomePct: clampPct((income / max) * 100),
    expensePct: clampPct((expense / max) * 100),
    // Keep 0–100 for layout; UI clamps edge so the mark is not clipped.
    planPct: planned > 0 ? clampPct((planned / max) * 100) : null,
  };
}

export function hasBridgeCashflowActiveSignal(
  incomeActual: number,
  expenseActual: number,
): boolean {
  return (
    magnitude(incomeActual) + magnitude(expenseActual) >=
    BRIDGE_CASHFLOW_MIN_SIGNAL_EUR
  );
}

/**
 * Landing period for the This · Last toggle.
 * Always the live calendar month — Last is opt-in. Phone and desktop match.
 */
export function resolveBridgeCashflowDefaultPeriod(_params?: {
  now?: Date;
  previousHasSignal?: boolean;
  currentHasSignal?: boolean;
  timeZone?: string | null;
}): BridgeCashflowPeriodKey {
  return "current";
}

export function parseBridgeCashflowPeriodKey(
  value: string | null | undefined,
): BridgeCashflowPeriodKey | null {
  if (value === "current" || value === "previous") return value;
  return null;
}

export function readBridgeCashflowPeriodPreference(
  asOfKey: string,
): BridgeCashflowPeriodKey | null {
  if (typeof window === "undefined") return null;
  try {
    const fromStorage = parseBridgeCashflowPeriodPreference(
      window.localStorage.getItem(BRIDGE_CASHFLOW_PERIOD_STORAGE_KEY),
      asOfKey,
    );
    if (fromStorage != null) return fromStorage;
  } catch {
    /* private mode / quota — fall through to memory */
  }
  return parseBridgeCashflowPeriodPreference(memoryPeriodPreference, asOfKey);
}

export function subscribeBridgeCashflowPeriodPreference(
  onStoreChange: () => void,
): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => onStoreChange();
  window.addEventListener(BRIDGE_CASHFLOW_PERIOD_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(BRIDGE_CASHFLOW_PERIOD_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

export function writeBridgeCashflowPeriodPreference(
  period: BridgeCashflowPeriodKey,
  asOfKey: string,
): void {
  if (typeof window === "undefined") return;
  const serialized = serializeBridgeCashflowPeriodPreference(period, asOfKey);
  memoryPeriodPreference = serialized;
  try {
    window.localStorage.setItem(BRIDGE_CASHFLOW_PERIOD_STORAGE_KEY, serialized);
  } catch {
    /* private mode / quota — memory still drives this session */
  }
  window.dispatchEvent(new Event(BRIDGE_CASHFLOW_PERIOD_CHANGE_EVENT));
}

/**
 * Resolve displayed period: stored preference when valid, else This month.
 */
export function resolveBridgeCashflowPeriod(params: {
  stored: BridgeCashflowPeriodKey | null;
  defaultPeriod: BridgeCashflowPeriodKey;
  hasPrevious: boolean;
}): BridgeCashflowPeriodKey {
  if (!params.hasPrevious) return "current";
  if (params.stored === "previous" || params.stored === "current") {
    return params.stored;
  }
  return params.defaultPeriod;
}

/**
 * Build the Bridge cashflow overview snapshot.
 * Returns null when household is not in play (omit the panel entirely).
 */
export function buildBridgeCashflowOverviewSnapshot(
  input: BuildBridgeCashflowOverviewInput,
): BridgeCashflowOverviewSnapshot | null {
  if (!input.hasHousehold) return null;

  const incomeRaw = finiteOrZero(input.incomeActual);
  const expenseRaw = finiteOrZero(input.expenseActual);
  // Display / bar magnitudes (unsigned). Net prefers server net (can be signed).
  const incomeActual = magnitude(incomeRaw);
  const expenseActual = magnitude(expenseRaw);
  const incomePlanned = magnitude(finiteOrZero(input.incomePlanned));
  const expensePlanned = magnitude(finiteOrZero(input.expensePlanned));
  const netActual =
    input.netActual != null && Number.isFinite(input.netActual)
      ? input.netActual
      : incomeRaw - expenseRaw;

  const now = input.now ?? new Date();
  const calendarElapsedPct = monthCalendarElapsedPct(
    input.year,
    input.month,
    now,
    input.timeZone,
  );
  const monthClosed = isCalendarMonthClosed(
    input.year,
    input.month,
    now,
    input.timeZone,
  );
  const expenseSpentPct = spendProgressPct(expenseActual, expensePlanned);
  const active = hasBridgeCashflowActiveSignal(incomeActual, expenseActual);

  const pace = !active
    ? null
    : monthClosed
      ? resolveBridgeCashflowClosedPace(expenseSpentPct)
      : resolveBridgeCashflowPace({ expenseSpentPct, calendarElapsedPct });

  return {
    year: input.year,
    month: input.month,
    monthLabel: input.monthLabel,
    status: active ? "active" : "empty",
    monthClosed,
    incomeActual,
    expenseActual,
    netActual,
    incomePlanned,
    expensePlanned,
    expenseSpentPct,
    calendarElapsedPct,
    pace,
    bars: buildBridgeCashflowBarWidths({
      incomeActual,
      expenseActual,
      expensePlanned,
    }),
    actualsHref: `/budget/spend?year=${input.year}&month=${input.month}`,
    planHref: `/budget?year=${input.year}`,
    topExpenseCategory: input.topExpenseCategory?.trim() || null,
    topExpenseActual:
      input.topExpenseActual != null &&
      Number.isFinite(input.topExpenseActual) &&
      input.topExpenseActual > 0
        ? input.topExpenseActual
        : null,
    spendGravity: input.spendGravity ?? [],
    categoryPlan: input.categoryPlan ?? [],
    priorSameDayNet:
      !monthClosed &&
      input.priorSameDayNet != null &&
      Number.isFinite(input.priorSameDayNet)
        ? input.priorSameDayNet
        : null,
  };
}

/**
 * Current + optional previous month for the whisper period toggle.
 * Returns null when household is not in play.
 */
export function buildBridgeCashflowOverviewPair(
  input: BuildBridgeCashflowOverviewPairInput,
): BridgeCashflowOverviewPair | null {
  if (!input.hasHousehold) return null;

  const now = input.now ?? new Date();
  const timeZone = input.timeZone?.trim() || DEFAULT_CAPTAIN_TIMEZONE;
  const current = buildBridgeCashflowOverviewSnapshot({
    ...input.current,
    hasHousehold: true,
    now,
    timeZone,
  });
  if (!current) return null;

  const previousRaw =
    input.previous != null
      ? buildBridgeCashflowOverviewSnapshot({
          ...input.previous,
          hasHousehold: true,
          now,
          timeZone,
        })
      : null;
  // Only expose last month when it has actuals — no dead toggle.
  const previous =
    previousRaw != null && previousRaw.status === "active" ? previousRaw : null;

  return {
    current,
    previous,
    timeZone,
    defaultPeriod: resolveBridgeCashflowDefaultPeriod({
      now,
      previousHasSignal: previous != null,
      currentHasSignal: current.status === "active",
      timeZone,
    }),
  };
}
