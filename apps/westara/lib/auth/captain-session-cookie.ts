import "server-only";

import type { NextApiRequest } from "next";
import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { encode, getToken, type JWT } from "next-auth/jwt";

import {
  CAPTAIN_SESSION_JWT_MAX_AGE_SEC,
  isSessionSid,
  sessionCookieJar,
} from "@/lib/auth/captain-session-shared";
import { authSecret, secureAuthCookiesEnabled } from "@/lib/env";

/**
 * `sid` lives inside the existing NextAuth session cookie. This module
 * rewrites that same cookie after a token_version bump. It does not set a
 * second cookie.
 */
export function captainSessionCookieName(secure: boolean): string {
  return secure
    ? "__Secure-next-auth.session-token"
    : "next-auth.session-token";
}

const SESSION_COOKIE_NAMES = [
  "next-auth.session-token",
  "__Secure-next-auth.session-token",
] as const;

const SESSION_COOKIE_CHUNK_SUFFIXES = [".0", ".1", ".2", ".3"] as const;

type SessionCookieOptions = {
  httpOnly: true;
  sameSite: "lax";
  path: "/";
  secure: boolean;
  maxAge: 0;
};

export type CaptainSessionCookieJar = {
  set: (name: string, value: string, options: SessionCookieOptions) => void;
};

/**
 * Expire the NextAuth session cookie and its chunks on a response.
 * Only a Route Handler may do this. A render-time `cookies().set` throws,
 * the stale cookie survives, and /login sends the captain back to /bridge.
 */
export function clearCaptainSessionCookieJar(
  store: CaptainSessionCookieJar,
  secure: boolean,
): void {
  for (const name of SESSION_COOKIE_NAMES) {
    const options: SessionCookieOptions = {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: name.startsWith("__Secure-") || secure,
      maxAge: 0,
    };
    store.set(name, "", options);
    for (const suffix of SESSION_COOKIE_CHUNK_SUFFIXES) {
      store.set(`${name}${suffix}`, "", options);
    }
  }
}

/**
 * Sid on the cookie this request still carries, when it belongs to `userId`.
 * Sign-in reads this before the new cookie is written so a copied JWT from
 * the same browser stops working.
 */
export async function readPreviousCaptainSessionSid(
  userId: string,
): Promise<string | null> {
  try {
    const store = await cookies();
    const secure = secureAuthCookiesEnabled();
    const name = captainSessionCookieName(secure);
    const jar = sessionCookieJar(store.getAll(), name);
    if (Object.keys(jar).length === 0) return null;
    const token = await getToken({
      req: { cookies: jar, headers: {} } as NextApiRequest,
      secret: authSecret(),
      secureCookie: secure,
      cookieName: name,
    });
    if (!token || token.sub !== userId) return null;
    const sid = typeof token.sid === "string" ? token.sid : "";
    return isSessionSid(sid) ? sid : null;
  } catch {
    return null;
  }
}

export async function readCurrentSessionToken(
  request: NextRequest,
): Promise<JWT | null> {
  const secure = secureAuthCookiesEnabled();
  const token = await getToken({
    req: request,
    secret: authSecret(),
    secureCookie: secure,
  });
  return token;
}

export async function writeReissuedSessionCookie(input: {
  token: JWT;
  tokenVersion: number;
  sid: string | null;
}): Promise<void> {
  const secure = secureAuthCookiesEnabled();
  const name = captainSessionCookieName(secure);
  const encoded = await encode({
    token: {
      ...input.token,
      sub: input.token.sub,
      tokenVersion: input.tokenVersion,
      sid: input.sid ?? undefined,
      sidSeenAt: Date.now(),
      sidRejected: false,
    },
    secret: authSecret(),
    maxAge: CAPTAIN_SESSION_JWT_MAX_AGE_SEC,
  });
  const options = {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge: CAPTAIN_SESSION_JWT_MAX_AGE_SEC,
  };
  const store = await cookies();
  for (const suffix of [".0", ".1", ".2", ".3"]) {
    store.set(`${name}${suffix}`, "", { ...options, maxAge: 0 });
  }
  store.set(name, encoded, options);
}
