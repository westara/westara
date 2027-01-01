/**
 * Request-scoped bag for NextAuth Email `sendVerificationRequest`.
 * next/headers `cookies()` is empty inside that callback on the App Router
 * handler, so the Turnstile pass is copied from the incoming Request.
 */
import { AsyncLocalStorage } from "node:async_hooks";

import { overlayAuthFlowErrorOnRedirectUrl } from "@/lib/auth/auth-signin-result-shared";
import type { EmailLinkRequest } from "@/lib/auth/email-link-handoff-shared";

type AuthRequestContext = {
  turnstilePass: string | undefined;
  flowError: string | undefined;
  turnstilePassConsumed: boolean;
  emailLink: EmailLinkRequest | undefined;
  /** Browser an emailed sign-in code will work in. */
  emailCodeBrowserKey: string | undefined;
  /** Name Apple sent along with the first sign-in. */
  appleName: string | undefined;
};

const authRequestContext = new AsyncLocalStorage<AuthRequestContext>();

export function runAuthRequestContext<T>(
  turnstilePass: string | undefined,
  fn: () => T,
  emailLink?: EmailLinkRequest,
  emailCodeBrowserKey?: string,
  appleName?: string,
): T {
  return authRequestContext.run(
    {
      turnstilePass,
      flowError: undefined,
      turnstilePassConsumed: false,
      emailLink,
      emailCodeBrowserKey,
      appleName,
    },
    fn,
  );
}

/** Set only while an emailed link is being requested or opened. */
export function peekAuthEmailLink(): EmailLinkRequest | undefined {
  return authRequestContext.getStore()?.emailLink;
}

export function peekEmailCodeBrowserKey(): string | undefined {
  return authRequestContext.getStore()?.emailCodeBrowserKey;
}

/** Set only while Apple returns someone for the first time. */
export function peekAppleName(): string | undefined {
  return authRequestContext.getStore()?.appleName;
}

export function peekAuthTurnstilePass(): string | undefined {
  return authRequestContext.getStore()?.turnstilePass;
}

export function markTurnstilePassConsumed(): void {
  const store = authRequestContext.getStore();
  if (store) store.turnstilePassConsumed = true;
}

export function peekTurnstilePassConsumed(): boolean {
  return authRequestContext.getStore()?.turnstilePassConsumed === true;
}

export function setAuthFlowError(code: string): void {
  const store = authRequestContext.getStore();
  if (store) store.flowError = code;
}

export function peekAuthFlowError(): string | undefined {
  return authRequestContext.getStore()?.flowError;
}

/** Rewrite NextAuth `{ url }` JSON so the client sees RATE_LIMITED / Turnstile. */
export async function applyAuthFlowErrorToJsonResponse(
  res: Response,
  baseOrigin: string,
): Promise<Response> {
  const flowError = peekAuthFlowError();
  if (!flowError) return res;
  const contentType = res.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return res;

  let data: { url?: unknown };
  try {
    data = (await res.clone().json()) as { url?: unknown };
  } catch {
    return res;
  }
  if (typeof data.url !== "string" || data.url.length === 0) return res;

  const nextUrl = overlayAuthFlowErrorOnRedirectUrl(
    data.url,
    flowError,
    baseOrigin,
  );
  if (nextUrl === data.url) return res;

  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.delete("content-encoding");
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ ...data, url: nextUrl }), {
    status: res.status,
    headers,
  });
}
