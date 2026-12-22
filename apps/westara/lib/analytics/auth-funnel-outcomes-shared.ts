/**
 * First-party auth conversion outcomes — pure types + rate helpers.
 * Counts only (no email/userId). Layout tags density experiments.
 */

import { AUTH_CONVERSION_LAYOUT } from "@/lib/analytics/auth-conversion-funnel-shared";

export const AUTH_FUNNEL_OUTCOME_EVENTS = [
  "login_success",
  "login_failed",
  "signup_completed",
  "signup_failed",
  "email_verified",
] as const;

export type AuthFunnelOutcomeEvent =
  (typeof AUTH_FUNNEL_OUTCOME_EVENTS)[number];

export type AuthFunnelDailyRow = {
  event: string;
  count: number;
};

export type AuthFunnelPulseSlice = {
  /** Experiment / layout id for the density test. */
  layout: string;
  loginSuccess7d: number;
  loginFailed7d: number;
  signupCompleted7d: number;
  signupFailed7d: number;
  emailVerified7d: number;
  /**
   * Failures / (successes + failures). Null when no login attempts recorded.
   */
  loginErrorRate7d: number | null;
  /**
   * email_verified / signup_completed in window. Null when no signups.
   * Proxy for “signed up → verified” when events are complete.
   */
  signupToVerifiedRate7d: number | null;
};

export function defaultAuthFunnelLayout(): string {
  return AUTH_CONVERSION_LAYOUT;
}

/** Max layout tag length (matches practical PK key size; rejects dump/injection bloat). */
export const AUTH_FUNNEL_LAYOUT_MAX_LEN = 64;

/** Clamp load windows so Ops queries stay bounded. */
export const AUTH_FUNNEL_LOAD_DAYS_MAX = 90;

export function normalizeAuthFunnelLayout(layout?: string | null): string {
  const trimmed = layout?.trim();
  if (!trimmed) return defaultAuthFunnelLayout();
  return trimmed.slice(0, AUTH_FUNNEL_LAYOUT_MAX_LEN);
}

export function clampAuthFunnelLoadDays(days: number): number {
  if (!Number.isFinite(days)) return 7;
  return Math.min(AUTH_FUNNEL_LOAD_DAYS_MAX, Math.max(1, Math.floor(days)));
}

export function isAuthFunnelOutcomeEvent(
  value: string,
): value is AuthFunnelOutcomeEvent {
  return (AUTH_FUNNEL_OUTCOME_EVENTS as readonly string[]).includes(value);
}

/** UTC calendar day as YYYY-MM-DD (matches Postgres `date` text form). */
export function utcDayString(d: Date = new Date()): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Inclusive window start for the last `days` UTC calendar days ending at `now`.
 * days=7 → today and the previous 6 UTC dates.
 */
export function authFunnelWindowStartDay(
  days: number,
  now: Date = new Date(),
): string {
  const n = Math.max(1, Math.floor(days));
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  start.setUTCDate(start.getUTCDate() - (n - 1));
  return utcDayString(start);
}

/** Safe rate in 0–1, null when denominator is 0. */
export function safeRate(
  numerator: number,
  denominator: number,
): number | null {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0
  ) {
    return null;
  }
  if (numerator < 0) return null;
  return numerator / denominator;
}

export function sumEventCounts(
  rows: readonly AuthFunnelDailyRow[],
  event: AuthFunnelOutcomeEvent,
): number {
  let total = 0;
  for (const row of rows) {
    if (row.event === event) {
      const n = Number(row.count);
      if (Number.isFinite(n) && n > 0) total += n;
    }
  }
  return total;
}

export function buildAuthFunnelPulseSlice(
  rows: readonly AuthFunnelDailyRow[],
  layout: string = defaultAuthFunnelLayout(),
): AuthFunnelPulseSlice {
  const loginSuccess7d = sumEventCounts(rows, "login_success");
  const loginFailed7d = sumEventCounts(rows, "login_failed");
  const signupCompleted7d = sumEventCounts(rows, "signup_completed");
  const signupFailed7d = sumEventCounts(rows, "signup_failed");
  const emailVerified7d = sumEventCounts(rows, "email_verified");

  return {
    layout,
    loginSuccess7d,
    loginFailed7d,
    signupCompleted7d,
    signupFailed7d,
    emailVerified7d,
    loginErrorRate7d: safeRate(loginFailed7d, loginSuccess7d + loginFailed7d),
    signupToVerifiedRate7d: safeRate(emailVerified7d, signupCompleted7d),
  };
}

export function emptyAuthFunnelPulseSlice(
  layout: string = defaultAuthFunnelLayout(),
): AuthFunnelPulseSlice {
  return buildAuthFunnelPulseSlice([], layout);
}

/** Format 0–1 rate as percent string for Ops UI. */
export function formatAuthFunnelRate(rate: number | null): string {
  if (rate == null) return "—";
  return `${Math.round(rate * 100)}\u00a0%`;
}
