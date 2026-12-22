/**
 * Short-lived HMAC grants proving a recent successful captain TOTP verify.
 * JWT `twoFactorSatisfied` may only flip true when a valid grant is presented.
 *
 * Pure crypto — pass `authSecret()` at call sites.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const CAPTAIN_TWO_FACTOR_SESSION_GRANT_TTL_MS = 10 * 60_000;

const PURPOSE = "captain_two_factor_session" as const;

export type CaptainTwoFactorSessionGrantPayload = {
  p: typeof PURPOSE;
  sub: string;
  exp: number;
  jti: string;
  ea: number | null;
  tv: number;
};

export type CaptainTwoFactorSessionGrantClaims = {
  enabledAtMs: number | null;
  tokenVersion: number;
};

function signPayload(payloadB64: string, secret: string): string {
  return createHmac("sha256", secret).update(payloadB64).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

function newJti(): string {
  return randomBytes(16).toString("base64url");
}

export function createCaptainTwoFactorSessionGrant(
  userId: string,
  secret: string,
  claims: CaptainTwoFactorSessionGrantClaims,
  nowMs = Date.now(),
  ttlMs = CAPTAIN_TWO_FACTOR_SESSION_GRANT_TTL_MS,
): string {
  const payload: CaptainTwoFactorSessionGrantPayload = {
    p: PURPOSE,
    sub: userId,
    exp: nowMs + ttlMs,
    jti: newJti(),
    ea: claims.enabledAtMs,
    tv: claims.tokenVersion,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${payloadB64}.${signPayload(payloadB64, secret)}`;
}

export function parseCaptainTwoFactorSessionGrant(
  grant: string,
  userId: string,
  secret: string,
  nowMs = Date.now(),
): CaptainTwoFactorSessionGrantPayload | null {
  if (!grant || !userId || !secret) return null;
  const dot = grant.indexOf(".");
  if (dot <= 0 || dot === grant.length - 1) return null;

  const payloadB64 = grant.slice(0, dot);
  const sig = grant.slice(dot + 1);
  const expected = signPayload(payloadB64, secret);
  if (!safeEqual(sig, expected)) return null;

  try {
    const json = Buffer.from(payloadB64, "base64url").toString("utf8");
    const payload = JSON.parse(
      json,
    ) as Partial<CaptainTwoFactorSessionGrantPayload>;
    if (payload.p !== PURPOSE) return null;
    if (payload.sub !== userId) return null;
    if (typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) {
      return null;
    }
    if (payload.exp <= nowMs) return null;
    if (typeof payload.jti !== "string" || payload.jti.length < 8) return null;
    if (typeof payload.tv !== "number" || !Number.isFinite(payload.tv)) {
      return null;
    }
    if (payload.ea !== null && typeof payload.ea !== "number") return null;
    if (payload.ea !== null && !Number.isFinite(payload.ea)) return null;

    return {
      p: PURPOSE,
      sub: payload.sub,
      exp: payload.exp,
      jti: payload.jti,
      ea: payload.ea ?? null,
      tv: payload.tv,
    };
  } catch {
    return null;
  }
}

export function captainTwoFactorSessionGrantClaimsMatch(
  payload: CaptainTwoFactorSessionGrantPayload,
  live: CaptainTwoFactorSessionGrantClaims,
): boolean {
  if (payload.tv !== live.tokenVersion) return false;
  if (payload.ea === null && live.enabledAtMs === null) return true;
  if (payload.ea === null || live.enabledAtMs === null) return false;
  return Math.abs(payload.ea - live.enabledAtMs) < 1000;
}
