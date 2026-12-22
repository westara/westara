/**
 * Settings OAuth link-intent cookie payload.
 * Bound to userId so a later login-tab click cannot reuse the flag.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export const OAUTH_LINK_INTENT_VERSION = "v1";
export const OAUTH_LINK_INTENT_MAX_AGE_SEC = 10 * 60;

function signPayload(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

/** `v1.<userId>.<iat>.<hmac>` */
export function signOauthLinkIntent(input: {
  userId: string;
  secret: string;
  issuedAtSec?: number;
}): string {
  const userId = input.userId.trim();
  const iat = String(input.issuedAtSec ?? Math.floor(Date.now() / 1000));
  const payload = `${OAUTH_LINK_INTENT_VERSION}.${userId}.${iat}`;
  return `${payload}.${signPayload(payload, input.secret)}`;
}

/** HMAC-verified userId from the Settings link-intent cookie, or null. */
export function parseOauthLinkIntent(input: {
  value: string | undefined;
  secret: string;
  maxAgeSec: number;
  nowSec?: number;
}): { userId: string } | null {
  const raw = input.value?.trim() ?? "";
  if (!raw || !input.secret) return null;
  const parts = raw.split(".");
  if (parts.length !== 4) return null;
  const [version, cookieUserId, iatRaw, mac] = parts;
  if (
    version !== OAUTH_LINK_INTENT_VERSION ||
    !cookieUserId ||
    !iatRaw ||
    !mac
  ) {
    return null;
  }
  const iat = Number(iatRaw);
  if (!Number.isInteger(iat) || iat <= 0) return null;
  const now = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (now < iat || now - iat > input.maxAgeSec) return null;
  const payload = `${version}.${cookieUserId}.${iatRaw}`;
  const expected = signPayload(payload, input.secret);
  if (!safeEqual(mac, expected)) return null;
  return { userId: cookieUserId };
}

export function oauthLinkIntentMatches(input: {
  value: string | undefined;
  userId: string | null;
  secret: string;
  maxAgeSec: number;
  nowSec?: number;
}): boolean {
  const userId = input.userId?.trim() ?? "";
  if (!userId) return false;
  const parsed = parseOauthLinkIntent(input);
  return parsed !== null && parsed.userId === userId;
}
