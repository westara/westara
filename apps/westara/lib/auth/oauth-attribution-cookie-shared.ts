/**
 * Short-lived host-only cookie for OAuth signup attribution.
 * Payload is parseSignupAttribution fields only (client writes, server sanitizes).
 */

import {
  parseSignupAttribution,
  type SignupAttributionPayload,
  signupAttributionHasValues,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";

export const OAUTH_ATTRIBUTION_COOKIE = "westara.oauth-attribution";
export const OAUTH_ATTRIBUTION_MAX_AGE_SEC = 30 * 60;

export function serializeOauthAttributionCookieValue(
  raw: unknown,
): string | null {
  const attribution = signupAttributionWithoutReferralCode(
    parseSignupAttribution(
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as Record<string, string | null | undefined>)
        : null,
    ),
  );
  const payload = signupAttributionToPayload(attribution);
  if (!payload || !signupAttributionHasValues(attribution)) return null;
  return encodeURIComponent(JSON.stringify(payload));
}

export function parseOauthAttributionCookieValue(
  raw: string | null | undefined,
): SignupAttributionPayload | null {
  if (!raw?.trim()) return null;
  try {
    const decoded = decodeURIComponent(raw.trim());
    const parsed: unknown = JSON.parse(decoded);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    const attribution = parseSignupAttribution(
      parsed as Record<string, string | null | undefined>,
    );
    return signupAttributionToPayload(attribution) ?? null;
  } catch {
    return null;
  }
}

export function oauthAttributionCookieWriteOptions(secure: boolean): {
  path: string;
  maxAge: number;
  sameSite: "lax" | "none";
  secure: boolean;
} {
  return {
    path: "/",
    maxAge: OAUTH_ATTRIBUTION_MAX_AGE_SEC,
    sameSite: secure ? "none" : "lax",
    secure,
  };
}
