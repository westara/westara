/** Early-access funnel pulse for Ops Cockpit — counts only, no PII. */

import {
  type AuthFunnelPulseSlice,
  emptyAuthFunnelPulseSlice,
  formatAuthFunnelRate,
} from "@/lib/analytics/auth-funnel-outcomes-shared";
import type { OpsCockpitAttentionItem } from "@/lib/ops/ops-cockpit-shared";
import {
  emptyOpsConnectActivationCounts,
  type OpsConnectActivationCounts,
} from "@/lib/ops/ops-connect-activation-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

export type OpsCockpitEarlyAccessPulse = {
  /** Users created in the last 7 UTC days. */
  signupsLast7d: number;
  /** Email unverified and account older than 48h (stuck verification). */
  emailUnverifiedStuck: number;
  /**
   * Households whose owner has null onboardingCompletedAt (excludes fixture owners).
   * Comparable to real-household tenant counts — not abandoned profile-only signups.
   */
  onboardingIncomplete: number;
  /** Feedback with status `new`. */
  feedbackNew: number;
  /** Households with billing_mode = comped. */
  compedActive: number;
  /** Comped with comped_until within the next 14 days (inclusive). */
  compedExpiringWithin14d: number;
  /**
   * First-party auth outcome rollups (login/signup/verify counters).
   * Null only when the pulse is empty/stub; otherwise always present.
   */
  authFunnel: AuthFunnelPulseSlice;
  /** Live connect household counts — no user ids, brands, or IBANs. */
  connectActivation: OpsConnectActivationCounts;
};

export function emptyEarlyAccessPulse(): OpsCockpitEarlyAccessPulse {
  return {
    signupsLast7d: 0,
    emailUnverifiedStuck: 0,
    onboardingIncomplete: 0,
    feedbackNew: 0,
    compedActive: 0,
    compedExpiringWithin14d: 0,
    authFunnel: emptyAuthFunnelPulseSlice(),
    connectActivation: emptyOpsConnectActivationCounts(),
  };
}

export { formatAuthFunnelRate };

/** Cockpit "Auth health" used to link here, which is the page you are already on. */
export const OPS_LOGIN_FAILURE_HREF = "/ops/auth#passwords";

/** Warn once the 7-day password sample is large enough to mean something. */
const LOGIN_FAILURE_RATE = 0.35;
const LOGIN_FAILURE_MIN_ATTEMPTS = 10;

export function loginFailureAttemptCount(funnel: AuthFunnelPulseSlice): number {
  return funnel.loginSuccess7d + funnel.loginFailed7d;
}

/** Bad-password share. Rate limit, challenge, and unverified email are not in it. */
export function isElevatedLoginFailure(funnel: AuthFunnelPulseSlice): boolean {
  return (
    funnel.loginErrorRate7d != null &&
    funnel.loginErrorRate7d >= LOGIN_FAILURE_RATE &&
    loginFailureAttemptCount(funnel) >= LOGIN_FAILURE_MIN_ATTEMPTS
  );
}

export function loginFailureQueueDetail(funnel: AuthFunnelPulseSlice): string {
  const rate = formatAuthFunnelRate(funnel.loginErrorRate7d);
  return `${rate} of password attempts failed · ${funnel.loginFailed7d} failed / ${funnel.loginSuccess7d} ok (7d). Wrong password only. Auth switches will not clear it.`;
}

/** What the Auth page tells staff to do. Counts stay off this list. */
export const OPS_LOGIN_FAILURE_ACTIONS = [
  "A failed attempt is a password the account rejected.",
  "A rate limit, the challenge, an unverified email, Google, and Apple are not in this rate.",
  "Leave Challenge, Registration, Google, and Apple as they are.",
  "A small sample is usually one captain retrying. Wait.",
  "If the rate stays high for several days, search logs for auth.login.failed and look for one email or one IP.",
] as const;

/** Days left until ISO date (UTC date-only). Null when no expiry. */
export function daysUntilCompedExpiry(
  untilIso: string | null | undefined,
  now: Date = new Date(),
): number | null {
  if (!untilIso) return null;
  const until = new Date(untilIso);
  if (Number.isNaN(until.getTime())) return null;
  const ms =
    Date.UTC(until.getUTCFullYear(), until.getUTCMonth(), until.getUTCDate()) -
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round(ms / 86_400_000);
}

export function isCompedExpiringSoon(
  untilIso: string | null | undefined,
  withinDays = 14,
  now: Date = new Date(),
): boolean {
  const days = daysUntilCompedExpiry(untilIso, now);
  if (days == null) return false;
  return days >= 0 && days <= withinDays;
}

/**
 * Attention items derived from early-access pulse (queues, not stack failures).
 */
export function buildEarlyAccessAttentionItems(
  pulse: OpsCockpitEarlyAccessPulse,
): OpsCockpitAttentionItem[] {
  const items: OpsCockpitAttentionItem[] = [];

  if (pulse.emailUnverifiedStuck > 0) {
    const severity: OpsHealthStatus =
      pulse.emailUnverifiedStuck >= 10 ? "warn" : "ok";
    items.push({
      id: "ea-unverified",
      severity,
      title: "Unverified email stuck",
      detail: `${pulse.emailUnverifiedStuck} account${pulse.emailUnverifiedStuck === 1 ? "" : "s"} older than 48h still unverified`,
      href: "/ops/search",
      cta: "Search tenants",
    });
  }

  if (pulse.compedExpiringWithin14d > 0) {
    items.push({
      id: "ea-comped-expiring",
      severity: pulse.compedExpiringWithin14d >= 5 ? "warn" : "ok",
      title: "Comped plans expiring",
      detail: `${pulse.compedExpiringWithin14d} complimentary grant${pulse.compedExpiringWithin14d === 1 ? "" : "s"} end within 14 days`,
      href: "/ops/billing",
      cta: "Open grants",
    });
  }

  if (pulse.onboardingIncomplete > 0) {
    items.push({
      id: "ea-onboarding",
      severity: "ok",
      title: "Onboarding incomplete",
      detail: `${pulse.onboardingIncomplete} household${pulse.onboardingIncomplete === 1 ? "" : "s"} with owner still in onboarding${pulse.signupsLast7d > 0 ? ` · ${pulse.signupsLast7d} signup${pulse.signupsLast7d === 1 ? "" : "s"} in 7d` : ""}`,
      href: "/ops/search",
      cta: "Review",
    });
  }

  const funnel = pulse.authFunnel;
  if (isElevatedLoginFailure(funnel) && funnel.loginErrorRate7d != null) {
    items.push({
      id: "ea-login-errors",
      severity: funnel.loginErrorRate7d >= 0.5 ? "warn" : "ok",
      title: "Elevated login failures",
      detail: loginFailureQueueDetail(funnel),
      href: OPS_LOGIN_FAILURE_HREF,
      cta: "What to do",
    });
  }

  if (
    funnel.signupCompleted7d >= 3 &&
    funnel.signupToVerifiedRate7d != null &&
    funnel.signupToVerifiedRate7d < 0.4
  ) {
    items.push({
      id: "ea-verify-drop",
      severity: "warn",
      title: "Low signup → verify rate",
      detail: `${formatAuthFunnelRate(funnel.signupToVerifiedRate7d)} verified after ${funnel.signupCompleted7d} signups (7d)`,
      href: "/ops/search",
      cta: "Search tenants",
    });
  }

  return items;
}
