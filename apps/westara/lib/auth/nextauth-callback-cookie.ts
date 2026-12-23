import "server-only";

import { cookies } from "next/headers";

import { callbackPathFromNextAuthCookie } from "@/lib/auth/auth-callback-shared";
import { peekAuthEmailLink } from "@/lib/auth/auth-request-context";
import { secureAuthCookiesEnabled } from "@/lib/env";

export function nextAuthCallbackUrlCookieName(): string {
  return secureAuthCookiesEnabled()
    ? "__Secure-next-auth.callback-url"
    : "next-auth.callback-url";
}

/** Same-origin relative callback path from the NextAuth cookie, or empty. */
export async function readNextAuthCallbackPath(): Promise<string> {
  const store = await cookies();
  const raw = store.get(nextAuthCallbackUrlCookieName())?.value ?? "";
  return callbackPathFromNextAuthCookie(raw);
}

/**
 * Callback path for an emailed link. The request itself comes first: on the
 * first send the cookie is not written yet, and on another device it never is.
 */
export async function readEmailLinkCallbackPath(): Promise<string> {
  return (
    peekAuthEmailLink()?.callbackPath || (await readNextAuthCallbackPath())
  );
}
