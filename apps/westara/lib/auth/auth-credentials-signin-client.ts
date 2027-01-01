/**
 * Client-only credentials sign-in with CSRF retry + session verify + hard nav.
 *
 * Does **not** use next-auth/react `signIn()` — that client path can call
 * `window.location` when `/api/auth/providers` fails or the provider list is
 * empty (cold start / flaky first fetch), which looks like a full reload with
 * no session established. E2E already posts the credentials callback directly;
 * product login uses the same contract.
 *
 * Pure result parsing lives in `auth-signin-result-shared.ts` (Vitest-friendly).
 */
import { getSession } from "next-auth/react";

import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import type { AuthConversionSurface } from "@/lib/analytics/auth-conversion-funnel-shared";
import {
  credentialsSignInError,
  shouldRetryCredentialsSignIn,
} from "@/lib/auth/auth-signin-result-shared";
import {
  trackUmamiEvent,
  UMAMI_EVENTS,
} from "@/lib/captain/analytics/umami-event-client";
import { promoteFunnelLocaleToProductUi } from "@/lib/i18n/locale-preference-client";

export type CredentialsSignInInput = {
  email: string;
  password: string;
  /** Optional Turnstile token when the widget is enforced on this surface. */
  turnstileToken?: string;
  callbackUrl: string;
  /**
   * Funnel surface for CSRF-retry telemetry (defaults to login).
   * Sovereign setup is not a conversion surface — still tags as login.
   */
  surface?: AuthConversionSurface;
};

export type CredentialsSignInOutcome =
  | { ok: true; csrfRetried: boolean }
  | { ok: false; errorCode: string; csrfRetried: boolean };

type CredentialsCallbackResult = {
  url?: string;
  status: number;
};

const CSRF_CACHE_TTL_MS = 5 * 60_000;
let csrfWarmPromise: Promise<string | null> | null = null;
let cachedCsrfToken: { token: string; fetchedAt: number } | null = null;

function readCachedCsrfToken(): string | null {
  if (!cachedCsrfToken) return null;
  if (Date.now() - cachedCsrfToken.fetchedAt > CSRF_CACHE_TTL_MS) {
    cachedCsrfToken = null;
    return null;
  }
  return cachedCsrfToken.token;
}

/** Invalidate any cached CSRF token (called before a CSRF bounce retry). */
export function invalidateCachedCsrfToken(): void {
  cachedCsrfToken = null;
  csrfWarmPromise = null;
}

/**
 * Prefetch NextAuth CSRF cookie while the user fills the form.
 * Call from login/sign-up mount so the first credentials POST rarely bounces
 * and can reuse the token without a second GET /api/auth/csrf roundtrip.
 * Safe to call multiple times (deduped).
 */
export function warmCredentialsCsrf(): void {
  if (typeof window === "undefined") return;
  if (readCachedCsrfToken() || csrfWarmPromise) return;
  csrfWarmPromise = fetchCsrfToken()
    .then((token) => {
      cachedCsrfToken = { token, fetchedAt: Date.now() };
      return token;
    })
    .catch(() => {
      // Allow a later submit-time fetch to retry.
      csrfWarmPromise = null;
      return null;
    });
}

/** Wait for the mount-time CSRF prefetch before the first auth POST. */
export async function awaitCredentialsCsrfWarm(): Promise<void> {
  if (csrfWarmPromise) {
    await csrfWarmPromise.catch(() => undefined);
  }
}

/** Return the warmed CSRF token when fresh, otherwise fetch a new one. */
export async function getOrFetchCsrfToken(options?: {
  fresh?: boolean;
}): Promise<string> {
  if (options?.fresh) {
    invalidateCachedCsrfToken();
  } else {
    const cached = readCachedCsrfToken();
    if (cached) return cached;
    if (csrfWarmPromise) {
      const warmed = await csrfWarmPromise.catch(() => null);
      if (warmed) return warmed;
    }
  }
  const token = await fetchCsrfToken();
  cachedCsrfToken = { token, fetchedAt: Date.now() };
  return token;
}

/**
 * Password sign-in with `json=true` credentials callback.
 * Retries once on silent NextAuth CSRF bounce; verifies session before ok.
 * Does not navigate.
 */
export async function signInWithCredentials(
  input: CredentialsSignInInput,
): Promise<CredentialsSignInOutcome> {
  return signInWithCallback({
    provider: "credentials",
    fields: {
      email: input.email,
      password: input.password,
      ...(input.turnstileToken !== undefined
        ? { turnstileToken: input.turnstileToken }
        : {}),
    },
    callbackUrl: input.callbackUrl,
    surface: input.surface,
  });
}

/** One-time token from `/api/auth/passkey/verify`. Same retry and checks. */
export async function signInWithPasskeyToken(input: {
  token: string;
  callbackUrl: string;
}): Promise<CredentialsSignInOutcome> {
  return signInWithCallback({
    provider: "passkey",
    fields: { token: input.token },
    callbackUrl: input.callbackUrl,
  });
}

type CallbackSignInInput = {
  provider: "credentials" | "passkey";
  fields: Record<string, string>;
  callbackUrl: string;
  surface?: AuthConversionSurface;
};

async function signInWithCallback(
  input: CallbackSignInInput,
): Promise<CredentialsSignInOutcome> {
  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const surface = input.surface ?? "login";

  // Ensure warm finished (or failed) before first POST so cookie is set.
  await awaitCredentialsCsrfWarm();

  let csrfRetried = false;
  let result: CredentialsCallbackResult;
  try {
    result = await postCredentialsCallback(input);
  } catch {
    return { ok: false, errorCode: "CredentialsSignin", csrfRetried: false };
  }

  let errorCode = credentialsSignInError(toSignInClientResult(result), origin);

  // CSRF cookie race: first POST can bounce with ?csrf=true and no error field.
  // NextAuth checks CSRF *before* authorize, so the Turnstile token is not
  // consumed on a pure CSRF bounce and may be reused on the single retry.
  if (errorCode && shouldRetryCredentialsSignIn(errorCode)) {
    csrfRetried = true;

    trackAuthConversionEvent("auth.login.csrf_retry", {
      surface,
      errorCode: "CSRF",
    });
    if (process.env.NODE_ENV === "development") {
      console.info("[auth] credentials CSRF bounce — retrying once", {
        surface,
        callbackPath: safePathForLog(input.callbackUrl),
      });
    }

    try {
      result = await postCredentialsCallback(input, { freshCsrf: true });
    } catch {
      return { ok: false, errorCode: "CredentialsSignin", csrfRetried };
    }
    errorCode = credentialsSignInError(toSignInClientResult(result), origin);

    if (process.env.NODE_ENV === "development") {
      console.info("[auth] credentials CSRF retry result", {
        surface,
        ok: !errorCode,
        errorCode: errorCode ?? undefined,
      });
    }
  }

  if (errorCode) return { ok: false, errorCode, csrfRetried };

  // Cookie must be readable before hard-nav; otherwise proxy bounces to /login
  // (feels like "reload, still signed out"). Session jar can lag the Set-Cookie
  // from the credentials callback by a tick — poll briefly before failing.
  const session = await waitForSession();
  if (!session?.user) {
    if (process.env.NODE_ENV === "development") {
      console.info("[auth] credentials callback ok but session empty", {
        surface,
        callbackPath: safePathForLog(input.callbackUrl),
      });
    }
    return { ok: false, errorCode: "CredentialsSignin", csrfRetried };
  }

  return { ok: true, csrfRetried };
}

/** Poll getSession after credentials Set-Cookie (cold first login race). */
async function waitForSession(
  attempts = 10,
  delayMs = 75,
): Promise<{ user?: unknown } | null> {
  for (let i = 0; i < attempts; i += 1) {
    const session = await getSession().catch(() => null);
    if (session?.user) return session;
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  return null;
}

/**
 * Full document navigation after a successful credentials session cookie set.
 * Soft `router.push` can race proxy `getToken` on the first load.
 * Promotes leftover non-product locales to EN product UI before navigation.
 */
export function navigateAfterCredentialsSignIn(callbackUrl: string): void {
  // Callers reach this only after a verified session, so one `login` per success.
  trackUmamiEvent(UMAMI_EVENTS.login);
  promoteFunnelLocaleToProductUi();
  window.location.assign(callbackUrl);
}

async function postCredentialsCallback(
  input: CallbackSignInInput,
  options?: { freshCsrf?: boolean },
): Promise<CredentialsCallbackResult> {
  const csrfToken = await getOrFetchCsrfToken({ fresh: options?.freshCsrf });
  const body = new URLSearchParams({
    ...input.fields,
    csrfToken,
    callbackUrl: input.callbackUrl,
    json: "true",
  });

  const res = await fetch(`/api/auth/callback/${input.provider}`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    credentials: "same-origin",
  });

  // NextAuth may return an error redirect URL in the JSON body on non-2xx
  // (e.g. CSRF bounce, CredentialsSignin). Always parse when possible and
  // surface HTTP status separately for credentialsSignInError().
  let url: string | undefined;
  try {
    const data = (await res.json()) as { url?: unknown };
    if (typeof data.url === "string" && data.url.length > 0) {
      url = data.url;
    }
  } catch {
    // Non-JSON body — treat as failure via status below.
  }

  return { url, status: res.status };
}

export async function fetchCsrfToken(): Promise<string> {
  const res = await fetch("/api/auth/csrf", {
    method: "GET",
    credentials: "same-origin",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error("CSRF");
  }
  const data = (await res.json()) as { csrfToken?: unknown };
  if (typeof data.csrfToken !== "string" || data.csrfToken.length === 0) {
    throw new Error("CSRF");
  }
  return data.csrfToken;
}

function toSignInClientResult(result: CredentialsCallbackResult) {
  const errorFromUrl = extractErrorFromUrl(result.url);
  // NextAuth maps authorize failures to 401; CSRF bounce is often 200/302 + url.
  const ok = result.status >= 200 && result.status < 400 && !errorFromUrl;
  return {
    error: errorFromUrl,
    ok,
    status: result.status,
    url: result.url ?? null,
  };
}

function extractErrorFromUrl(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(
      rawUrl,
      typeof window !== "undefined"
        ? window.location.origin
        : "http://localhost",
    );
    return u.searchParams.get("error");
  } catch {
    return null;
  }
}

/** Relative path only for logs — never log query tokens or emails. */
function safePathForLog(callbackUrl: string): string {
  try {
    if (callbackUrl.startsWith("/")) {
      return callbackUrl.split("?")[0]?.slice(0, 128) ?? "/";
    }
    const u = new URL(callbackUrl, "http://localhost");
    return (u.pathname || "/").slice(0, 128);
  } catch {
    return "/";
  }
}
