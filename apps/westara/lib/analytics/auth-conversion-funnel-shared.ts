/**
 * Soft client-side auth funnel events (consent-gated Vercel track + dev logs).
 *
 * **Ops source of truth** is server outcomes in `auth_funnel_daily`
 * (`lib/analytics/auth-funnel-outcomes.ts`) — login/signup/verify counts, no PII.
 * Client events are optional product telemetry only.
 */

export const AUTH_CONVERSION_LAYOUT = "v2-density-split" as const;

export type AuthConversionSurface = "login" | "sign-up" | "verify-email";

export type AuthConversionEventName =
  | "auth.login.view"
  | "auth.login.submit_success"
  | "auth.login.submit_error"
  /** Silent NextAuth CSRF bounce — client retries credentials once. */
  | "auth.login.csrf_retry"
  | "auth.signup.view"
  | "auth.signup.submit_success"
  | "auth.signup.submit_error"
  | "auth.verify.view"
  | "auth.conversion.pane";

export type AuthConversionEventProps = {
  surface?: AuthConversionSurface;
  pane?: "wealth" | "household";
  /** Layout experiment id */
  layout?: typeof AUTH_CONVERSION_LAYOUT;
  /** ms from view → success when available */
  durationMs?: number;
  errorCode?: string;
};

export function authConversionSessionKey(
  surface: AuthConversionSurface,
): string {
  return `captain.auth.funnel.${surface}.t0`;
}

/** Drop absurd leftover session timers (e.g. tab open overnight). */
export const AUTH_CONVERSION_DURATION_MAX_MS = 60 * 60 * 1000;

/**
 * Sanitize duration for analytics payloads. Undefined / non-finite / negative → omit.
 */
export function clampAuthConversionDurationMs(
  ms: number | undefined,
): number | undefined {
  if (ms === undefined) return undefined;
  if (!Number.isFinite(ms) || ms < 0) return undefined;
  return Math.min(Math.round(ms), AUTH_CONVERSION_DURATION_MAX_MS);
}

/** Whitelist-only props for Vercel track (no free-form PII). */
export function buildAuthConversionTrackPayload(
  props: AuthConversionEventProps,
  durationMs?: number,
): Record<string, string | number> {
  const payload: Record<string, string | number> = {
    layout: props.layout ?? AUTH_CONVERSION_LAYOUT,
  };
  if (props.surface) payload.surface = props.surface;
  if (props.pane) payload.pane = props.pane;
  const clamped = clampAuthConversionDurationMs(durationMs ?? props.durationMs);
  if (clamped !== undefined) payload.durationMs = clamped;
  if (props.errorCode) {
    const code = props.errorCode.trim().slice(0, 64);
    if (code) payload.errorCode = code;
  }
  return payload;
}
