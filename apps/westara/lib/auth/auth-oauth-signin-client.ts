/**
 * OAuth start via CSRF POST to /api/auth/signin/{provider} then follow Location.
 * Does not use next-auth/react signIn() (same cold-start issue as credentials).
 */

import { normalizeReferralCode } from "@captain/marketing-shared/referral-public-shared";
import {
  awaitCredentialsCsrfWarm,
  getOrFetchCsrfToken,
} from "@/lib/auth/auth-credentials-signin-client";
import {
  OAUTH_ATTRIBUTION_COOKIE,
  oauthAttributionCookieWriteOptions,
  serializeOauthAttributionCookieValue,
} from "@/lib/auth/oauth-attribution-cookie-shared";
import {
  parseSignupAttribution,
  type SignupAttributionPayload,
  signupAttributionToPayload,
  signupAttributionWithoutReferralCode,
} from "@/lib/captain/auth/signup-attribution-shared";

export type OauthProviderId = "google" | "apple";

function writeAttributionCookie(raw: unknown): void {
  if (typeof document === "undefined") return;
  const value = serializeOauthAttributionCookieValue(raw);
  if (!value) return;
  const opts = oauthAttributionCookieWriteOptions(
    window.location.protocol === "https:",
  );
  // biome-ignore lint/suspicious/noDocumentCookie: host-only attribution for the OAuth redirect hop
  document.cookie = [
    `${OAUTH_ATTRIBUTION_COOKIE}=${value}`,
    `Path=${opts.path}`,
    `Max-Age=${opts.maxAge}`,
    `SameSite=${opts.sameSite}`,
    opts.secure ? "Secure" : "",
  ]
    .filter(Boolean)
    .join("; ");
}

export async function fetchReferralOauthTicket(
  code: string,
): Promise<string | null> {
  if (!normalizeReferralCode(code)) return null;
  try {
    const res = await fetch("/api/auth/referral-pending", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code }),
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { ticket?: unknown };
    return typeof data.ticket === "string" ? data.ticket : null;
  } catch {
    return null;
  }
}

export async function signInWithOauth(input: {
  provider: OauthProviderId;
  callbackUrl: string;
  attribution?: SignupAttributionPayload | URLSearchParams | null;
  referralTicket?: string | null;
}): Promise<{ ok: false; errorCode: string } | { ok: true }> {
  const parsed = signupAttributionWithoutReferralCode(
    input.attribution instanceof URLSearchParams
      ? parseSignupAttribution(input.attribution)
      : parseSignupAttribution(input.attribution),
  );
  writeAttributionCookie(signupAttributionToPayload(parsed));

  try {
    await awaitCredentialsCsrfWarm();
    const csrfToken = await getOrFetchCsrfToken();
    const body = new URLSearchParams({
      csrfToken,
      callbackUrl: input.callbackUrl,
      json: "true",
    });
    if (input.referralTicket) body.set("referralTicket", input.referralTicket);

    const res = await fetch(`/api/auth/signin/${input.provider}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      credentials: "same-origin",
    });

    let url: string | undefined;
    try {
      const data = (await res.json()) as { url?: unknown };
      if (typeof data.url === "string" && data.url.length > 0) {
        url = data.url;
      }
    } catch {
      url = res.headers.get("Location") ?? undefined;
    }

    if (!url) {
      return { ok: false, errorCode: "OAUTH_DISABLED" };
    }

    window.location.assign(url);
    return { ok: true };
  } catch {
    return { ok: false, errorCode: "OAUTH_DISABLED" };
  }
}
