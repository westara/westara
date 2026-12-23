/**
 * Weekly product funnel. Pure: callers pass household facts, this returns
 * aggregates. No household id, name, email, or referrer in the result.
 * Weeks are ISO weeks of the signup instant in Europe/Berlin (cohort).
 */

import { signupTrialEndsAt } from "@captain/billing-shared";
import { MARKETING_LOCALES } from "@captain/marketing-shared";

import { isExcludedFromRealMetrics } from "@/lib/ops/fixture-tenant-shared";

export const FUNNEL_WEEK_COUNT = 12;
export const FUNNEL_TIME_ZONE = "Europe/Berlin";
export const FUNNEL_TRIAL_DAYS = 34;
export const FUNNEL_DAY7_MIN = 6;
export const FUNNEL_DAY7_MAX = 10;
/**
 * Starter shells are ordinary `accounts` rows. The table has no seed id,
 * source, or starter flag, and the catalog names are localized and editable,
 * so they are not a reliable marker. Accounts created at or before
 * `households.created_at` plus this window are not a first account.
 * A real account created in the window is skipped too. A shell inserted
 * later (onboarding re-complete) is not excluded by this window.
 * `funnel-query.ts` applies the same cutoff as `interval '60 seconds'`.
 */
export const FUNNEL_STARTER_ACCOUNT_WINDOW_MS = 60_000;

const LOCALE_CODES = new Set<string>(MARKETING_LOCALES);

export type FunnelHouseholdFact = {
  signedUpAt: string;
  locale: string;
  isDemo: boolean;
  ownerEmail: string | null;
  firstImportAt: string | null;
  /** Europe/Berlin calendar days (YYYY-MM-DD) with a sign-in. */
  loginDays: string[];
  paidStartedAt: string | null;
  /**
   * On a paid SaaS plan, with no recorded first card payment.
   * Counted in `countPaidStartUnknown`. Never a weekly conversion.
   */
  paidStartUnknown: boolean;
  /** When the Solo trial counter started. Falls back to signup. */
  trialUsedAt: string | null;
  /**
   * First time a real net-worth total existed. Null when it never has.
   * A timestamp only — not the amount.
   */
  firstNetWorthAt: string | null;
  /**
   * First booking, non-zero account value, or non-zero holding.
   * A timestamp only — not the amount.
   */
  firstRealBookAt: string | null;
  /** When onboarding finished. Null when it never has. */
  onboardingCompletedAt: string | null;
  /** Optional sanitized signup attribution from `signup_attributions`. */
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  utmContent?: string | null;
  refCode?: string | null;
};

export type FunnelIsoWeek = {
  isoYear: number;
  isoWeek: number;
  weekStart: string;
};

export type FunnelWeek = {
  isoYear: number;
  isoWeek: number;
  weekStart: string;
  label: string;
  /** Umami sessions for this ISO week. Null when Umami is not connected. */
  visits: number | null;
  /** signup_click plus marketing_cta_click. Null when Umami is not connected. */
  signupClicks: number | null;
  signUps: number;
  /** Sign-ups in this week that started a Solo trial. */
  trialStarts: number;
  firstImports: number;
  day7Returns: number;
  conversions: number;
  /** Sign-ups in this week who reached a real total within 7 days. */
  firstNetWorth7d: number;
  /** firstNetWorth7d / signUps. Null when the week has no sign-ups. */
  firstNetWorthRate: number | null;
  /**
   * Sign-ups who reached a real book on the same Berlin day onboarding
   * finished, divided by sign-ups. Null when the week has no sign-ups.
   */
  firstSessionRealBookRate: number | null;
  /**
   * Median whole minutes from onboarding finish to the first real book.
   * Null when nobody in the week has both timestamps.
   */
  medianMinutesToRealBook: number | null;
  signUpsByLocale: Record<string, number>;
};

export const FIRST_NET_WORTH_WINDOW_MS = 7 * 86_400_000;

/** True when the first real total landed within 7 days of signup. */
export function reachedFirstNetWorthWithin7Days(
  fact: Pick<FunnelHouseholdFact, "signedUpAt" | "firstNetWorthAt">,
): boolean {
  if (!fact.firstNetWorthAt) return false;
  const start = Date.parse(fact.signedUpAt);
  const done = Date.parse(fact.firstNetWorthAt);
  if (!Number.isFinite(start) || !Number.isFinite(done)) return false;
  const delta = done - start;
  return delta >= 0 && delta <= FIRST_NET_WORTH_WINDOW_MS;
}

/** Whole minutes from onboarding finish to the first real book. */
export function minutesFromOnboardingToRealBook(
  fact: Pick<FunnelHouseholdFact, "onboardingCompletedAt" | "firstRealBookAt">,
): number | null {
  if (!fact.onboardingCompletedAt || !fact.firstRealBookAt) return null;
  const start = Date.parse(fact.onboardingCompletedAt);
  const done = Date.parse(fact.firstRealBookAt);
  if (!Number.isFinite(start) || !Number.isFinite(done)) return null;
  const delta = done - start;
  if (delta < 0) return null;
  return Math.round(delta / 60_000);
}

/**
 * The first real book landed on the same Europe/Berlin day onboarding
 * finished. That day is the first session. There is no session table.
 */
export function reachedRealBookSameDay(
  fact: Pick<FunnelHouseholdFact, "onboardingCompletedAt" | "firstRealBookAt">,
): boolean {
  if (minutesFromOnboardingToRealBook(fact) == null) return false;
  return (
    berlinCalendarDate(new Date(fact.onboardingCompletedAt ?? "")) ===
    berlinCalendarDate(new Date(fact.firstRealBookAt ?? ""))
  );
}

/** Median of whole minutes. Even counts use the mean of the two middle values. */
export function medianMinutes(values: readonly number[]): number | null {
  const sorted = values.filter((value) => Number.isFinite(value) && value >= 0);
  if (sorted.length === 0) return null;
  sorted.sort((left, right) => left - right);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid] ?? null;
  const left = sorted[mid - 1];
  const right = sorted[mid];
  if (left == null || right == null) return null;
  return Math.round((left + right) / 2);
}

/**
 * Rolling 7-day signup cohort. Counts only.
 * The bot digest publishes the suppressed rate, not these counts.
 */
export function countFirstNetWorthCohort(
  facts: readonly FunnelHouseholdFact[],
  now: Date,
): { signUps: number; reached: number } {
  const start = now.getTime() - FIRST_NET_WORTH_WINDOW_MS;
  let signUps = 0;
  let reached = 0;
  for (const fact of facts) {
    if (isFunnelHouseholdExcluded(fact)) continue;
    const signed = Date.parse(fact.signedUpAt);
    if (!Number.isFinite(signed) || signed < start || signed > now.getTime()) {
      continue;
    }
    signUps += 1;
    if (reachedFirstNetWorthWithin7Days(fact)) reached += 1;
  }
  return { signUps, reached };
}

/**
 * Rolling 7-day signup cohort. Counts only.
 * Reached means the first real book landed on the same Berlin day
 * onboarding finished. The bot digest publishes the suppressed rate.
 */
export function countFirstSessionRealBookCohort(
  facts: readonly FunnelHouseholdFact[],
  now: Date,
): { signUps: number; reached: number } {
  const start = now.getTime() - FIRST_NET_WORTH_WINDOW_MS;
  let signUps = 0;
  let reached = 0;
  for (const fact of facts) {
    if (isFunnelHouseholdExcluded(fact)) continue;
    const signed = Date.parse(fact.signedUpAt);
    if (!Number.isFinite(signed) || signed < start || signed > now.getTime()) {
      continue;
    }
    signUps += 1;
    if (reachedRealBookSameDay(fact)) reached += 1;
  }
  return { signUps, reached };
}

function civilUtc(yyyyMmDd: string): Date {
  const [year, month, day] = yyyyMmDd.split("-").map(Number);
  return new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, day ?? 1));
}

export function berlinCalendarDate(instant: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: FUNNEL_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

export function addCivilDays(yyyyMmDd: string, days: number): string {
  const date = civilUtc(yyyyMmDd);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isoWeekOfCivilDate(yyyyMmDd: string): FunnelIsoWeek {
  const date = civilUtc(yyyyMmDd);
  const weekday = date.getUTCDay() || 7;
  const thursday = new Date(date);
  thursday.setUTCDate(date.getUTCDate() + 4 - weekday);
  const isoYear = thursday.getUTCFullYear();
  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4Weekday = jan4.getUTCDay() || 7;
  const week1Monday = new Date(jan4);
  week1Monday.setUTCDate(jan4.getUTCDate() - (jan4Weekday - 1));
  const week1Thursday = week1Monday.getTime() + 3 * 86_400_000;
  const isoWeek =
    1 + Math.round((thursday.getTime() - week1Thursday) / (7 * 86_400_000));
  const weekStartDate = new Date(date);
  weekStartDate.setUTCDate(date.getUTCDate() - (weekday - 1));
  return {
    isoYear,
    isoWeek,
    weekStart: weekStartDate.toISOString().slice(0, 10),
  };
}

export function funnelWeekWindows(
  now: Date,
  count = FUNNEL_WEEK_COUNT,
): FunnelIsoWeek[] {
  const current = isoWeekOfCivilDate(berlinCalendarDate(now));
  const weeks: FunnelIsoWeek[] = [];
  for (let index = 0; index < count; index += 1) {
    weeks.push(isoWeekOfCivilDate(addCivilDays(current.weekStart, -7 * index)));
  }
  return weeks;
}

function weekLabel(week: FunnelIsoWeek): string {
  return `${week.isoYear}-W${String(week.isoWeek).padStart(2, "0")}`;
}

function emptyLocaleCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const locale of MARKETING_LOCALES) counts[locale] = 0;
  return counts;
}

function civilDayNumber(yyyyMmDd: string): number {
  return Math.floor(civilUtc(yyyyMmDd).getTime() / 86_400_000);
}

function countsAsDay7(signupAt: Date, loginDays: string[]): boolean {
  const signupDay = civilDayNumber(berlinCalendarDate(signupAt));
  return loginDays.some((day) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
    const offset = civilDayNumber(day) - signupDay;
    return offset >= FUNNEL_DAY7_MIN && offset <= FUNNEL_DAY7_MAX;
  });
}

function countsAsConversion(
  signupAt: Date,
  trialUsedAt: string | null,
  paidStartedAt: string | null,
): boolean {
  if (!paidStartedAt) return false;
  const paid = new Date(paidStartedAt);
  if (Number.isNaN(paid.getTime())) return false;
  const trialStart = trialUsedAt ? new Date(trialUsedAt) : signupAt;
  if (Number.isNaN(trialStart.getTime())) return false;
  const trialEnd = signupTrialEndsAt(trialStart, FUNNEL_TRIAL_DAYS);
  return paid.getTime() <= trialEnd.getTime();
}

function localeKey(locale: string): string {
  const normalized = locale.trim().toLowerCase();
  return normalized || "en";
}

export function isFunnelHouseholdExcluded(fact: FunnelHouseholdFact): boolean {
  return fact.isDemo || isExcludedFromRealMetrics(fact.ownerEmail);
}

/** Postgres / driver shapes for the paid-start-unknown flag. */
export function paidStartUnknownFromCell(value: unknown): boolean {
  return (
    value === true ||
    value === "t" ||
    value === "true" ||
    value === 1 ||
    value === "1"
  );
}

/**
 * Paid SaaS households whose first card payment week is unknown.
 * Includes facts outside the displayed ISO weeks. Demo and fixture
 * emails are excluded. This is not a conversion count.
 */
export function countPaidStartUnknown(
  facts: readonly FunnelHouseholdFact[],
): number {
  let count = 0;
  for (const fact of facts) {
    if (!fact.paidStartUnknown) continue;
    if (isFunnelHouseholdExcluded(fact)) continue;
    count += 1;
  }
  return count;
}

/**
 * True when this account timestamp is late enough to count as a first account.
 * False for the starter-shell window described on
 * `FUNNEL_STARTER_ACCOUNT_WINDOW_MS`.
 */
export function accountCreatedAtCountsAsFirstImport(
  accountCreatedAt: Date | string | null | undefined,
  householdCreatedAt: Date | string,
): boolean {
  if (accountCreatedAt == null) return false;
  const accountMs =
    accountCreatedAt instanceof Date
      ? accountCreatedAt.getTime()
      : Date.parse(accountCreatedAt);
  const householdMs =
    householdCreatedAt instanceof Date
      ? householdCreatedAt.getTime()
      : Date.parse(householdCreatedAt);
  if (!Number.isFinite(accountMs) || !Number.isFinite(householdMs)) {
    return false;
  }
  return accountMs - householdMs > FUNNEL_STARTER_ACCOUNT_WINDOW_MS;
}

export function buildFunnelWeeks(
  facts: readonly FunnelHouseholdFact[],
  now: Date,
): FunnelWeek[] {
  const windows = funnelWeekWindows(now);
  const byStart = new Map<string, FunnelWeek>();
  const bucketMinutes = new Map<string, number[]>();
  for (const week of windows) {
    byStart.set(week.weekStart, {
      isoYear: week.isoYear,
      isoWeek: week.isoWeek,
      weekStart: week.weekStart,
      label: weekLabel(week),
      visits: null,
      signupClicks: null,
      signUps: 0,
      trialStarts: 0,
      firstImports: 0,
      day7Returns: 0,
      conversions: 0,
      firstNetWorth7d: 0,
      firstNetWorthRate: null,
      firstSessionRealBookRate: null,
      medianMinutesToRealBook: null,
      signUpsByLocale: emptyLocaleCounts(),
    });
  }

  for (const fact of facts) {
    if (isFunnelHouseholdExcluded(fact)) continue;
    const signedUp = new Date(fact.signedUpAt);
    if (Number.isNaN(signedUp.getTime())) continue;
    const week = isoWeekOfCivilDate(berlinCalendarDate(signedUp));
    const bucket = byStart.get(week.weekStart);
    if (!bucket) continue;
    bucket.signUps += 1;
    if (fact.trialUsedAt) bucket.trialStarts += 1;
    const locale = localeKey(fact.locale);
    bucket.signUpsByLocale[locale] = (bucket.signUpsByLocale[locale] ?? 0) + 1;
    if (fact.firstImportAt) bucket.firstImports += 1;
    if (reachedFirstNetWorthWithin7Days(fact)) bucket.firstNetWorth7d += 1;
    if (reachedRealBookSameDay(fact)) {
      bucket.firstSessionRealBookRate =
        (bucket.firstSessionRealBookRate ?? 0) + 1;
    }
    const minutes = minutesFromOnboardingToRealBook(fact);
    if (minutes != null) {
      const samples = bucketMinutes.get(week.weekStart) ?? [];
      samples.push(minutes);
      bucketMinutes.set(week.weekStart, samples);
    }
    if (countsAsDay7(signedUp, fact.loginDays)) bucket.day7Returns += 1;
    if (
      !fact.paidStartUnknown &&
      countsAsConversion(signedUp, fact.trialUsedAt, fact.paidStartedAt)
    ) {
      bucket.conversions += 1;
    }
  }

  for (const week of byStart.values()) {
    for (const locale of LOCALE_CODES) {
      week.signUpsByLocale[locale] = week.signUpsByLocale[locale] ?? 0;
    }
    week.firstNetWorthRate =
      week.signUps > 0 ? week.firstNetWorth7d / week.signUps : null;
    const sameDay = week.firstSessionRealBookRate ?? 0;
    week.firstSessionRealBookRate =
      week.signUps > 0 ? sameDay / week.signUps : null;
    week.medianMinutesToRealBook = medianMinutes(
      bucketMinutes.get(week.weekStart) ?? [],
    );
  }

  return windows.map((week) => {
    const row = byStart.get(week.weekStart);
    if (!row) {
      throw new Error(`Missing funnel week ${week.weekStart}`);
    }
    return row;
  });
}

function csvCell(value: number | null): string {
  return value == null ? "" : String(value);
}

/** Share as a plain decimal. Empty when the week has no sign-ups. */
function csvRate(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "";
  return String(Math.round(value * 10000) / 10000);
}

/** Same aggregates as the Ops table, plus the unknown paid-start figure. */
export function funnelWeeksToCsv(
  weeks: readonly FunnelWeek[],
  options?: { paidStartUnknown: number },
): string {
  const extraLocales = new Set<string>();
  for (const week of weeks) {
    for (const locale of Object.keys(week.signUpsByLocale)) {
      if (!LOCALE_CODES.has(locale)) extraLocales.add(locale);
    }
  }
  const locales = [...MARKETING_LOCALES, ...[...extraLocales].sort()];
  const header = [
    "week",
    "week_start",
    "visits",
    "signup_clicks",
    "sign_ups",
    "first_imports",
    "day7_returns",
    "conversions",
    "net_worth_7d",
    "net_worth_7d_rate",
    "first_number_same_day_rate",
    "median_minutes_to_first_number",
    "trial_starts",
    ...locales.map((locale) => `sign_ups_${locale}`),
  ];
  const lines = [header.join(",")];
  for (const week of weeks) {
    lines.push(
      [
        week.label,
        week.weekStart,
        csvCell(week.visits),
        csvCell(week.signupClicks),
        String(week.signUps),
        String(week.firstImports),
        String(week.day7Returns),
        String(week.conversions),
        String(week.firstNetWorth7d),
        csvRate(week.firstNetWorthRate),
        csvRate(week.firstSessionRealBookRate),
        csvCell(week.medianMinutesToRealBook),
        String(week.trialStarts),
        ...locales.map((locale) => String(week.signUpsByLocale[locale] ?? 0)),
      ].join(","),
    );
  }
  if (options) {
    lines.push(`paid_start_unknown,${options.paidStartUnknown}`);
  }
  return `${lines.join("\n")}\n`;
}

export const FUNNEL_ATTRIBUTION_WINDOW_DAYS = 28;
const MAX_ATTRIBUTION_BUCKETS = 20;
const SAFE_ATTRIBUTION_KEY = /^[a-z0-9][a-z0-9_.-]{0,63}$/;

export type FunnelAttributionBucket = {
  key: string;
  signUps: number;
  trialStarts: number;
  firstImports: number;
  day7Returns: number;
  conversions: number;
};

export type FunnelAttributionReport = {
  windowDays: number;
  totalSignUps: number;
  bySource: FunnelAttributionBucket[];
  byCampaign: FunnelAttributionBucket[];
  byRef: FunnelAttributionBucket[];
};

export function normalizeAttributionBucketKey(
  raw: string | null | undefined,
): string | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned || cleaned.includes("@")) return null;
  return SAFE_ATTRIBUTION_KEY.test(cleaned) ? cleaned : null;
}

function addToBucket(
  map: Map<string, FunnelAttributionBucket>,
  key: string,
  flags: {
    trial: boolean;
    imported: boolean;
    day7: boolean;
    converted: boolean;
  },
): void {
  const existing = map.get(key) ?? {
    key,
    signUps: 0,
    trialStarts: 0,
    firstImports: 0,
    day7Returns: 0,
    conversions: 0,
  };
  existing.signUps += 1;
  if (flags.trial) existing.trialStarts += 1;
  if (flags.imported) existing.firstImports += 1;
  if (flags.day7) existing.day7Returns += 1;
  if (flags.converted) existing.conversions += 1;
  map.set(key, existing);
}

function sortAttributionBuckets(
  map: Map<string, FunnelAttributionBucket>,
  limit = MAX_ATTRIBUTION_BUCKETS,
): FunnelAttributionBucket[] {
  return [...map.values()]
    .sort(
      (a, b) =>
        b.signUps - a.signUps ||
        b.firstImports - a.firstImports ||
        a.key.localeCompare(b.key),
    )
    .slice(0, limit);
}

/**
 * Rolling N-day aggregate attribution from `signup_attributions`.
 * Aggregate counts only; demo/fixture households excluded.
 */
export function buildFunnelAttribution(
  facts: readonly FunnelHouseholdFact[],
  now: Date,
  windowDays = FUNNEL_ATTRIBUTION_WINDOW_DAYS,
): FunnelAttributionReport {
  const days = Math.max(1, Math.min(365, Math.floor(windowDays)));
  const startMs = now.getTime() - days * 86_400_000;
  const endMs = now.getTime();
  const bySource = new Map<string, FunnelAttributionBucket>();
  const byCampaign = new Map<string, FunnelAttributionBucket>();
  const byRef = new Map<string, FunnelAttributionBucket>();
  let totalSignUps = 0;

  for (const fact of facts) {
    if (isFunnelHouseholdExcluded(fact)) continue;
    const signedUp = new Date(fact.signedUpAt);
    const ms = signedUp.getTime();
    if (!Number.isFinite(ms) || ms < startMs || ms > endMs) continue;

    totalSignUps += 1;
    const flags = {
      trial: Boolean(fact.trialUsedAt),
      imported: Boolean(fact.firstImportAt),
      day7: countsAsDay7(signedUp, fact.loginDays),
      converted:
        !fact.paidStartUnknown &&
        countsAsConversion(signedUp, fact.trialUsedAt, fact.paidStartedAt),
    };

    const sourceKey = normalizeAttributionBucketKey(fact.utmSource) ?? "direct";
    addToBucket(bySource, sourceKey, flags);

    const campaignKey = normalizeAttributionBucketKey(fact.utmCampaign);
    if (campaignKey) addToBucket(byCampaign, campaignKey, flags);

    const refKey = normalizeAttributionBucketKey(fact.refCode);
    if (refKey) addToBucket(byRef, refKey, flags);
  }

  return {
    windowDays: days,
    totalSignUps,
    bySource: sortAttributionBuckets(bySource),
    byCampaign: sortAttributionBuckets(byCampaign),
    byRef: sortAttributionBuckets(byRef),
  };
}

export type WeeklyFunnelPulse = {
  current: FunnelWeek | null;
  previous: FunnelWeek | null;
};

/** Latest two ISO weeks for the Ops Marketing weekly review strip. */
export function summarizeWeeklyFunnelPulse(
  weeks: readonly FunnelWeek[],
): WeeklyFunnelPulse {
  return {
    current: weeks[0] ?? null,
    previous: weeks[1] ?? null,
  };
}
