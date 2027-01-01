/**
 * Settings OAuth link-intent cookie payload.
 * Bound to userId so a later login-tab click cannot reuse the flag, to the
 * token version so an email or password change ends a link already under way,
 * and to the provider that was chosen. `oauth-link-once.ts` lets it work once.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import type { OauthUnlinkProvider } from "@/lib/auth/oauth-unlink-policy-shared";

export const OAUTH_LINK_INTENT_VERSION = "v3";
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

/** `v3.<userId>.<tokenVersion>.<provider>.<iat>.<random>.<hmac>` */
export function signOauthLinkIntent(input: {
  userId: string;
  tokenVersion: number;
  provider: OauthUnlinkProvider;
  secret: string;
  issuedAtSec?: number;
}): string {
  const userId = input.userId.trim();
  const iat = String(input.issuedAtSec ?? Math.floor(Date.now() / 1000));
  const payload = `${OAUTH_LINK_INTENT_VERSION}.${userId}.${input.tokenVersion}.${input.provider}.${iat}.${randomBytes(16).toString("base64url")}`;
  return `${payload}.${signPayload(payload, input.secret)}`;
}

/**
 * HMAC-verified payload of the Settings link-intent cookie, or null. The caller
 * still compares `tokenVersion` with the account.
 */
export function parseOauthLinkIntent(input: {
  value: string | undefined;
  secret: string;
  maxAgeSec: number;
  nowSec?: number;
}): {
  userId: string;
  tokenVersion: number;
  provider: OauthUnlinkProvider;
} | null {
  const raw = input.value?.trim() ?? "";
  if (!raw || !input.secret) return null;
  const parts = raw.split(".");
  if (parts.length !== 7) return null;
  const [version, cookieUserId, versionRaw, provider, iatRaw, random, mac] =
    parts;
  if (
    version !== OAUTH_LINK_INTENT_VERSION ||
    !cookieUserId ||
    !versionRaw ||
    (provider !== "google" && provider !== "apple") ||
    !iatRaw ||
    !random ||
    !mac
  ) {
    return null;
  }
  const tokenVersion = Number(versionRaw);
  if (!Number.isInteger(tokenVersion) || tokenVersion < 0) return null;
  const iat = Number(iatRaw);
  if (!Number.isInteger(iat) || iat <= 0) return null;
  const now = input.nowSec ?? Math.floor(Date.now() / 1000);
  if (now < iat || now - iat > input.maxAgeSec) return null;
  const payload = `${version}.${cookieUserId}.${versionRaw}.${provider}.${iatRaw}.${random}`;
  const expected = signPayload(payload, input.secret);
  if (!safeEqual(mac, expected)) return null;
  return { userId: cookieUserId, tokenVersion, provider };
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
