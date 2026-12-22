import { cfoPackTodayIso } from "@/lib/captain/ai/cfo-pack-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";

/**
 * Bookings behind each category of one flow (expense by default). Split parents are not a booking
 * of their own — the legs are.
 */
export function spendHeroBookingCounts(
  rows: readonly {
    flow: string;
    category: string;
    splitRole?: string | null;
  }[],
  flow: BudgetFlow = "expense",
): Map<string, number> {
  const counts = new Map<string, number>();
  for (const row of rows) {
    if (row.flow !== flow || row.splitRole === "identity") continue;
    const category = row.category.trim();
    if (!category) continue;
    counts.set(category, (counts.get(category) ?? 0) + 1);
  }
  return counts;
}

export type SpendHeroLegendPlan = {
  planMarkPct: number | null;
  planPct: number;
  overPct: number;
};

/**
 * Plan line on a share-of-spending bar. The bar length stays the share.
 * Under plan the line sits in the empty track. Over plan it cuts the fill,
 * and only that cap is hatched.
 */
export function spendHeroLegendPlan(
  planned: number | null | undefined,
  actual: number,
  sharePct: number,
): SpendHeroLegendPlan {
  const quiet = { planMarkPct: null, planPct: 100, overPct: 0 };
  if (
    planned == null ||
    !(planned > 0) ||
    !(actual > 0) ||
    !(sharePct > 0) ||
    !Number.isFinite(planned) ||
    !Number.isFinite(actual)
  ) {
    return quiet;
  }
  const meter = spendHeroPlanMeter(spendHeroSpentPct(actual, planned));
  if (meter == null) return quiet;
  const over = meter.overPct > 0;
  const raw = over
    ? sharePct * (meter.planPct / 100)
    : sharePct * (planned / actual);
  return {
    planMarkPct: Math.min(98, Math.max(0, raw)),
    planPct: over ? meter.planPct : 100,
    overPct: over ? meter.overPct : 0,
  };
}

/**
 * Smallest over tail and plan stub, as a share of the track.
 * A 100,2% month still shows a cut. A far-over month keeps the plan mark.
 */
const SPEND_HERO_OVER_TAIL_MIN = 4;
const SPEND_HERO_PLAN_MARK_MIN = 12;

export type SpendHeroPlanMeter = {
  /** Within-plan share of the track. Under plan this is the spent percent. */
  planPct: number;
  /** Over-plan share. 0 keeps the single quiet fill. */
  overPct: number;
};

/**
 * One-decimal rounding, matching `formatPctPoints`, so a 100,0% label
 * stays on one fill. The euro whisper is decided separately.
 */
function spendHeroShownPct(spentPct: number): number {
  return Math.round(spentPct * 10) / 10;
}

/**
 * Actual / planned for this hero. No 200 cap — `spendProgressPct` keeps
 * that cap for the other screens.
 */
function spendHeroSpentPct(actual: number, planned: number): number | null {
  if (!(planned > 0) || !Number.isFinite(planned) || !Number.isFinite(actual)) {
    return null;
  }
  return (actual / planned) * 100;
}

/**
 * Under plan the track is the plan: the fill is spent, the rest is room left.
 * Over plan the track is the spend: `planPct` is the plan's share and
 * `overPct` is the part past the line. At 120,8% that is about 82,8 / 17,2.
 * Null hides the meter.
 */
export function spendHeroPlanMeter(
  spentPct: number | null,
): SpendHeroPlanMeter | null {
  if (spentPct == null || !Number.isFinite(spentPct)) return null;
  const spent = Math.max(0, spentPct);
  const shown = spendHeroShownPct(spent);
  if (shown <= 100) {
    return { planPct: shown >= 100 ? 100 : spent, overPct: 0 };
  }
  let planPct = (100 / spent) * 100;
  let overPct = 100 - planPct;
  if (overPct < SPEND_HERO_OVER_TAIL_MIN) {
    overPct = SPEND_HERO_OVER_TAIL_MIN;
    planPct = 100 - overPct;
  } else if (planPct < SPEND_HERO_PLAN_MARK_MIN) {
    planPct = SPEND_HERO_PLAN_MARK_MIN;
    overPct = 100 - planPct;
  }
  return { planPct, overPct };
}

/**
 * Plan still left. Null when there is no plan, or the period is on or over it.
 */
export function spendHeroPlanRemaining(
  planned: number,
  actual: number,
): number | null {
  if (!(planned > 0) || !Number.isFinite(planned) || !Number.isFinite(actual)) {
    return null;
  }
  const left = planned - actual;
  if (left <= 0.005) return null;
  return left;
}

/**
 * Amount past the plan. Null when there is no plan, or the period is on or under it.
 */
export function spendHeroPlanOver(
  planned: number,
  actual: number,
): number | null {
  if (!(planned > 0) || !Number.isFinite(planned) || !Number.isFinite(actual)) {
    return null;
  }
  const over = actual - planned;
  if (over <= 0.005) return null;
  return over;
}

export type SpendHeroPlanReadout = {
  /** Uncapped actual / planned. The printed label uses this. */
  spentPct: number;
  meter: SpendHeroPlanMeter;
  /** Euro overage, including when the label is still 100,0%. */
  overAmount: number | null;
  remaining: number | null;
};

/**
 * Plan line for the Ausgaben hero.
 * `progressPct` null hides the meter (no plan, or an account filter).
 * The hatch follows the one-decimal label. The whisper follows
 * actual − planned, down to half a cent.
 */
export function spendHeroPlanReadout(
  planned: number,
  actual: number,
  progressPct: number | null,
): SpendHeroPlanReadout | null {
  if (progressPct == null) return null;
  const spentPct = spendHeroSpentPct(actual, planned);
  if (spentPct == null) return null;
  const meter = spendHeroPlanMeter(spentPct);
  if (meter == null) return null;
  const overAmount = spendHeroPlanOver(planned, actual);
  const remaining =
    overAmount == null ? spendHeroPlanRemaining(planned, actual) : null;
  return { spentPct, meter, overAmount, remaining };
}

/**
 * The captain's calendar day (YYYY-MM-DD) in their profile time zone.
 * A missing, empty, or invalid zone falls back to the default captain zone.
 */
export function spendHeroTodayIso(
  timeZone: string | null | undefined,
  now: Date = new Date(),
): string {
  return cfoPackTodayIso(now, timeZone?.trim() || undefined);
}

export type SpendHeroPeriodProgress = {
  /** Share of the period that has passed, 0–100, today included. */
  elapsedPct: number;
  day: number;
  days: number;
};

/**
 * How far into the viewed period today is. Only the running month (or the
 * running year for "All") has a pace; past and future periods return null.
 * `todayIso` is the captain's calendar day (YYYY-MM-DD).
 */
export function spendHeroPeriodProgress(
  year: number,
  month: number | null,
  todayIso: string,
): SpendHeroPeriodProgress | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(todayIso);
  if (!match) return null;
  const todayYear = Number(match[1]);
  const todayMonth = Number(match[2]);
  const todayDay = Number(match[3]);
  if (year !== todayYear) return null;

  if (month == null) {
    const start = Date.UTC(year, 0, 1);
    const day =
      Math.round(
        (Date.UTC(year, todayMonth - 1, todayDay) - start) / 86_400_000,
      ) + 1;
    const days = Math.round((Date.UTC(year + 1, 0, 1) - start) / 86_400_000);
    return { elapsedPct: (day / days) * 100, day, days };
  }

  if (month !== todayMonth) return null;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { elapsedPct: (todayDay / days) * 100, day: todayDay, days };
}

/**
 * Where "today" sits on the plan meter. Under plan the track is the plan;
 * over plan the plan is only `meterPlanPct` of the track.
 */
export function spendHeroTodayMarkPct(
  elapsedPct: number,
  meter: SpendHeroPlanMeter,
): number {
  const clamped = Math.min(100, Math.max(0, elapsedPct));
  return meter.overPct > 0 ? (clamped * meter.planPct) / 100 : clamped;
}

/** What a category row's bar measures. */
export type CategoryBarLens = "plan" | "share";

export type CategoryBarGeometry = {
  /** Bar length on the track, 0–100. */
  fillPct: number;
  /** Solid part of the fill (flex weight). Under plan this is the whole fill. */
  planPct: number;
  /** Hatched cap past the plan (flex weight). 0 keeps one solid fill. */
  overPct: number;
  /** Plan line on the track, 0–100. Null hides it. */
  planMarkPct: number | null;
};

/**
 * One bar per category row.
 * `plan`: the track is the plan; over plan the track is the spend and the
 * part past the plan is hatched. No plan hides the bar.
 * `share`: the bar is the row's share of its section, with the plan line
 * the hero legend used.
 */
export function categoryRowBar(
  lens: CategoryBarLens,
  actual: number,
  planned: number,
  sharePct: number,
): CategoryBarGeometry | null {
  if (!Number.isFinite(actual) || !Number.isFinite(planned)) return null;
  if (lens === "share") {
    if (!(actual > 0) || !(sharePct > 0)) return null;
    const plan = spendHeroLegendPlan(planned, actual, sharePct);
    return {
      fillPct: Math.min(100, sharePct),
      planPct: plan.planPct,
      overPct: plan.overPct,
      planMarkPct: plan.planMarkPct,
    };
  }
  if (!(planned > 0)) return null;
  const meter = spendHeroPlanMeter(
    spendHeroSpentPct(Math.max(0, actual), planned),
  );
  if (meter == null) return null;
  if (meter.overPct > 0) {
    return {
      fillPct: 100,
      planPct: meter.planPct,
      overPct: meter.overPct,
      planMarkPct: meter.planPct,
    };
  }
  return {
    fillPct: Math.min(100, meter.planPct),
    planPct: 100,
    overPct: 0,
    planMarkPct: null,
  };
}

export type SpendMonthStripBar = {
  month: number;
  label: string;
  actual: number;
  planned: number;
  /** Bar height on the shared scale, 0–100. */
  heightPct: number;
  /** Plan tick on the same scale. Null without a plan. */
  planPct: number | null;
  overPlan: boolean;
  /** False for months with no plan lines and no bookings. */
  hasData: boolean;
};

/**
 * Twelve spending bars on one scale (the biggest actual or plan of the
 * year), so months compare at a glance. Months without data stay flat.
 */
export function spendMonthStripBars(
  series: readonly {
    month: number;
    label: string;
    actual: number;
    planned: number;
  }[],
  monthsWithData: ReadonlySet<number>,
): SpendMonthStripBar[] {
  const amount = (value: number) =>
    Number.isFinite(value) ? Math.max(0, value) : 0;
  const scale = series.reduce(
    (max, point) =>
      monthsWithData.has(point.month)
        ? Math.max(max, amount(point.actual), amount(point.planned))
        : max,
    0,
  );
  return series.map((point) => {
    const actual = amount(point.actual);
    const planned = amount(point.planned);
    const hasData = monthsWithData.has(point.month);
    const pct = (value: number) =>
      hasData && scale > 0 ? (value / scale) * 100 : 0;
    return {
      month: point.month,
      label: point.label,
      actual,
      planned,
      heightPct: pct(actual),
      planPct: hasData && planned > 0 ? pct(planned) : null,
      overPlan: planned > 0 && actual - planned > 0.005,
      hasData,
    };
  });
}
