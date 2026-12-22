import "server-only";

import { cookies } from "next/headers";

import { callbackPathFromNextAuthCookie } from "@/lib/auth/auth-callback-shared";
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
