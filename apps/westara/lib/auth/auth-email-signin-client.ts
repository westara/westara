/**
 * Client-only email (magic-link) sign-in with CSRF retry.
 *
 * Does **not** use next-auth/react `signIn("email")` — that path fetches
 * `/api/auth/providers` first and hard-navigates to `/api/auth/error` when
 * the list is empty (cold start), which lands on `/login?error=undefined`
 * and shows the generic "Sign-in failed" banner.
 */

import { trackAuthConversionEvent } from "@/lib/analytics/auth-conversion-funnel-client";
import type { AuthConversionSurface } from "@/lib/analytics/auth-conversion-funnel-shared";
import {
  awaitCredentialsCsrfWarm,
  getOrFetchCsrfToken,
} from "@/lib/auth/auth-credentials-signin-client";
import {
  emailSignInError,
  shouldRetryEmailSignIn,
} from "@/lib/auth/auth-signin-result-shared";
import { EMAIL_LINK_SIGNUP_PARAM } from "@/lib/auth/email-link-handoff-shared";

export type EmailSignInInput = {
  email: string;
  callbackUrl: string;
  surface?: AuthConversionSurface;
  /** Serialized sign-up facts. Travels in the emailed link. */
  signup?: string;
};

export type EmailSignInOutcome =
  | { ok: true; csrfRetried: boolean }
  | { ok: false; errorCode: string; csrfRetried: boolean };

type EmailSignInCallbackResult = {
  url?: string;
  status: number;
};

/**
 * Request a magic-link email via `json=true` signin/email POST.
 * Retries once on silent NextAuth CSRF bounce. Does not navigate.
 */
export async function signInWithEmail(
  input: EmailSignInInput,
): Promise<EmailSignInOutcome> {
  const origin =
    typeof window !== "undefined" ? window.location.origin : undefined;
  const surface = input.surface ?? "login";

  await awaitCredentialsCsrfWarm();

  let csrfRetried = false;
  let result: EmailSignInCallbackResult;
  try {
    result = await postEmailSignIn(input);
  } catch {
    return { ok: false, errorCode: "EmailSignin", csrfRetried: false };
  }

  let errorCode = emailSignInError(toSignInClientResult(result), origin);

  if (errorCode && shouldRetryEmailSignIn(errorCode)) {
    csrfRetried = true;
    trackAuthConversionEvent("auth.login.csrf_retry", {
      surface,
      errorCode: "CSRF",
    });
    if (process.env.NODE_ENV === "development") {
      console.info("[auth] email CSRF bounce — retrying once", { surface });
    }

    try {
      result = await postEmailSignIn(input, { freshCsrf: true });
    } catch {
      return { ok: false, errorCode: "EmailSignin", csrfRetried };
    }
    errorCode = emailSignInError(toSignInClientResult(result), origin);
  }

  if (errorCode) return { ok: false, errorCode, csrfRetried };
  return { ok: true, csrfRetried };
}

async function postEmailSignIn(
  input: EmailSignInInput,
  options?: { freshCsrf?: boolean },
): Promise<EmailSignInCallbackResult> {
  const csrfToken = await getOrFetchCsrfToken({ fresh: options?.freshCsrf });
  const body = new URLSearchParams({
    csrfToken,
    email: input.email,
    callbackUrl: input.callbackUrl,
    json: "true",
  });
  if (input.signup) body.set(EMAIL_LINK_SIGNUP_PARAM, input.signup);

  const res = await fetch("/api/auth/signin/email", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    credentials: "same-origin",
  });

  // NextAuth with `json=true` returns `{ url }` instead of following a 302.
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

function toSignInClientResult(result: EmailSignInCallbackResult) {
  return {
    error: null as string | null,
    ok: result.status >= 200 && result.status < 400,
    status: result.status,
    url: result.url ?? null,
  };
}
