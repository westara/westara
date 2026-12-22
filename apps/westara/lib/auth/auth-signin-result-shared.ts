/**
 * Pure helpers for NextAuth `json=true` sign-in POSTs.
 * NextAuth can fail silently as `ok: true` + `?csrf=true` when the CSRF
 * cookie is missing/mismatched — treat that as failure, not success.
 *
 * Used by `auth-credentials-signin-client.ts` and `auth-email-signin-client.ts`
 * (direct POST, not next-auth `signIn()`, which can hard-navigate on
 * providers fetch failure to `/login?error=undefined`).
 */

export type AuthSignInClientResult =
  | {
      error?: string | null;
      ok?: boolean;
      status?: number;
      url?: string | null;
    }
  | null
  | undefined;

/**
 * Returns an error code when credentials sign-in did not establish a session.
 * `null` means the client may navigate to the callback URL.
 */
export function credentialsSignInError(
  result: AuthSignInClientResult,
  baseOrigin = "http://localhost",
): string | null {
  if (!result) return "CredentialsSignin";
  if (result.error) return result.error;

  const rawUrl = result.url;
  if (typeof rawUrl === "string" && rawUrl.length > 0) {
    try {
      const u = new URL(rawUrl, baseOrigin);
      if (u.searchParams.get("csrf") === "true") return "CSRF";
      const err = u.searchParams.get("error");
      if (err) return err;
      // NextAuth CSRF bounce lands on /api/auth/signin (not app /login).
      if (u.pathname.includes("/api/auth/signin")) return "CSRF";
      if (
        u.pathname.endsWith("/error") ||
        u.pathname.includes("/api/auth/error")
      ) {
        return "CredentialsSignin";
      }
    } catch {
      // Malformed url — fall through to ok check.
    }
  }

  if (result.ok === false) return "CredentialsSignin";

  // Success responses always include a redirect URL (callback or error page).
  // Missing URL after an "ok" status is not a session.
  if (!rawUrl) return "CredentialsSignin";

  return null;
}

/**
 * Returns an error code when the email (magic-link) sign-in POST did not
 * queue a verification email. `null` means the client may show "check inbox".
 */
export function emailSignInError(
  result: AuthSignInClientResult,
  baseOrigin = "http://localhost",
): string | null {
  if (!result) return "EmailSignin";

  const parsed = parseSignInRedirectUrl(result.url, baseOrigin);
  if (parsed) {
    if (parsed.searchParams.get("csrf") === "true") return "CSRF";
    const err = normalizeAuthErrorParam(parsed.searchParams.get("error"));
    if (err) return err;
    if (parsed.pathname.includes("/api/auth/signin")) return "CSRF";
    if (
      parsed.pathname.endsWith("/error") ||
      parsed.pathname.includes("/api/auth/error")
    ) {
      return "EmailSignin";
    }
    if (
      parsed.searchParams.get("verify") === "1" ||
      parsed.searchParams.get("sent") === "1" ||
      parsed.pathname.includes("verify-request")
    ) {
      return null;
    }
  }

  const explicit = normalizeAuthErrorParam(result.error);
  if (explicit) return explicit;
  if (result.ok === false) return "EmailSignin";
  if (!result.url) return "EmailSignin";

  // Unknown redirect (including `/login` without verify=1) is not "sent".
  return "EmailSignin";
}

/** True when a single automatic re-attempt is appropriate (CSRF cookie race). */
export function shouldRetryCredentialsSignIn(errorCode: string): boolean {
  return errorCode === "CSRF";
}

export const shouldRetryEmailSignIn = shouldRetryCredentialsSignIn;

/**
 * NextAuth always maps `sendVerificationRequest` throws to `EmailSignin`.
 * Overlay the real code (TURNSTILE_FAILED / RATE_LIMITED / …) onto the
 * JSON redirect URL before the client parses it.
 */
export function overlayAuthFlowErrorOnRedirectUrl(
  url: string,
  flowError: string,
  baseOrigin = "http://localhost",
): string {
  try {
    const parsed = new URL(url, baseOrigin);
    parsed.searchParams.set("error", flowError);
    return parsed.toString();
  } catch {
    return url;
  }
}

function parseSignInRedirectUrl(
  rawUrl: string | null | undefined,
  baseOrigin: string,
): URL | null {
  if (typeof rawUrl !== "string" || rawUrl.length === 0) return null;
  try {
    return new URL(rawUrl, baseOrigin);
  } catch {
    return null;
  }
}

/** NextAuth may stringify a missing error as the literal `"undefined"`. */
function normalizeAuthErrorParam(
  value: string | null | undefined,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed === "undefined") return null;
  return trimmed;
}
