/** Client-safe entitlement API error shapes — parse 403/429 upgrade friction. */

import type { FeatureKey, QuotaKey } from "./catalog-shared";

export type EntitlementErrorCode =
  | "FEATURE_LOCKED"
  | "QUOTA_EXCEEDED"
  /** Monthly AI credits used up (Solo per person / Family pool) — info, not an upgrade prompt. */
  | "AI_MONTHLY_LIMIT_REACHED";

export type AiMonthlyLimitScope = "household" | "user";

export type EntitlementErrorPayload = {
  error: string;
  code?: EntitlementErrorCode;
  feature?: FeatureKey | string;
  quota?: QuotaKey | string;
  /** AI_MONTHLY_LIMIT_REACHED only: whose credits ran out. */
  scope?: AiMonthlyLimitScope;
  /** AI_MONTHLY_LIMIT_REACHED only: ISO reset instant (1st, 00:00 UTC). */
  resetsAt?: string;
};

export function isEntitlementErrorCode(
  value: unknown,
): value is EntitlementErrorCode {
  return (
    value === "FEATURE_LOCKED" ||
    value === "QUOTA_EXCEEDED" ||
    value === "AI_MONTHLY_LIMIT_REACHED"
  );
}

/**
 * English fallback text for AI_MONTHLY_LIMIT_REACHED (UI renders localized
 * `grokErrors.monthlyLimit*`). `resetsAt` is the 1st of next month, UTC.
 */
export function aiMonthlyLimitFallbackMessage(
  scope: AiMonthlyLimitScope,
  resetsAt: Date,
): string {
  const date = new Intl.DateTimeFormat("en", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(resetsAt);
  return scope === "household"
    ? `Your household has used up this month's AI credits. They reset on ${date}. Questions? support@westara.io`
    : `You've used up this month's AI credits. They reset on ${date}. Questions? support@westara.io`;
}

/** Parse structured entitlement errors from API JSON bodies. */
export function parseEntitlementErrorPayload(
  data: unknown,
): EntitlementErrorPayload | null {
  if (!data || typeof data !== "object") return null;
  const row = data as Record<string, unknown>;
  const error =
    typeof row.error === "string"
      ? row.error
      : typeof row.message === "string"
        ? row.message
        : null;
  if (!error?.trim()) return null;

  const code = isEntitlementErrorCode(row.code) ? row.code : undefined;
  const feature = typeof row.feature === "string" ? row.feature : undefined;
  const quota = typeof row.quota === "string" ? row.quota : undefined;

  if (!code && !feature && !quota) {
    const lower = error.toLowerCase();
    if (
      lower.includes("plan limit") ||
      lower.includes("quota") ||
      lower.includes("max_watchlist") ||
      lower.includes("max_symbols")
    ) {
      return { error: error.trim(), code: "QUOTA_EXCEEDED", quota };
    }
    if (
      lower.includes("not available on your plan") ||
      lower.includes("feature not available")
    ) {
      return { error: error.trim(), code: "FEATURE_LOCKED", feature };
    }
    return null;
  }

  return {
    error: error.trim(),
    code,
    feature,
    quota,
  };
}

export function isEntitlementFrictionPayload(
  payload: EntitlementErrorPayload | null,
): payload is EntitlementErrorPayload {
  if (!payload) return false;
  return payload.code === "QUOTA_EXCEEDED" || payload.code === "FEATURE_LOCKED";
}
