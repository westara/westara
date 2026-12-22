/**
 * Short-lived HMAC grants proving a recent successful staff TOTP verify.
 * JWT `staffMfaVerified` may only flip true when a valid grant is presented.
 *
 * Pure crypto — pass `authSecret()` at call sites (unit-testable without env).
 * Server mint/consume (enabledAt + tokenVersion binding, single-use jti) lives in
 * `staff-mfa-session-grant-server.ts`.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/** How long a grant remains acceptable for session.update (covers recovery-code ack). */
export const STAFF_MFA_SESSION_GRANT_TTL_MS = 10 * 60_000;

const PURPOSE = "staff_mfa_session" as const;

export type StaffMfaSessionGrantPayload = {
  p: typeof PURPOSE;
  sub: string;
  exp: number;
  /** Single-use id (consumed server-side on successful session.update). */
  jti: string;
  /**
   * MFA `enabledAt` as unix ms, or `null` when minting in a window where enabledAt
   * is not yet set (should not happen for session verify; setup mint after enable).
   */
  ea: number | null;
  /** `users.token_version` at mint — invalidates after password/session revoke bumps. */
  tv: number;
};

export type StaffMfaSessionGrantClaims = {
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

/** Mint after successful setup verify, session verify, or regenerate (TOTP-gated). */
export function createStaffMfaSessionGrant(
  userId: string,
  secret: string,
  claims: StaffMfaSessionGrantClaims,
  nowMs = Date.now(),
  ttlMs = STAFF_MFA_SESSION_GRANT_TTL_MS,
): string {
  const payload: StaffMfaSessionGrantPayload = {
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

/**
 * Crypto + shape validation only (no DB / single-use).
 * Returns payload when signature, purpose, user, and expiry check out.
 */
export function parseStaffMfaSessionGrant(
  grant: string,
  userId: string,
  secret: string,
  nowMs = Date.now(),
): StaffMfaSessionGrantPayload | null {
  if (!grant || !userId || !secret) return null;
  const dot = grant.indexOf(".");
  if (dot <= 0 || dot === grant.length - 1) return null;

  const payloadB64 = grant.slice(0, dot);
  const sig = grant.slice(dot + 1);
  const expected = signPayload(payloadB64, secret);
  if (!safeEqual(sig, expected)) return null;

  try {
    const json = Buffer.from(payloadB64, "base64url").toString("utf8");
    const payload = JSON.parse(json) as Partial<StaffMfaSessionGrantPayload>;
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

/**
 * Returns true when crypto + user + expiry pass.
 * Prefer `parseStaffMfaSessionGrant` + server consume for full policy.
 */
export function verifyStaffMfaSessionGrant(
  grant: string,
  userId: string,
  secret: string,
  nowMs = Date.now(),
): boolean {
  return parseStaffMfaSessionGrant(grant, userId, secret, nowMs) !== null;
}

/** True when grant claims still match live MFA / session posture. */
export function staffMfaSessionGrantClaimsMatch(
  payload: StaffMfaSessionGrantPayload,
  live: StaffMfaSessionGrantClaims,
): boolean {
  if (payload.tv !== live.tokenVersion) return false;
  if (payload.ea === null && live.enabledAtMs === null) return true;
  if (payload.ea === null || live.enabledAtMs === null) return false;
  // Allow 1s skew on timestamp serialization.
  return Math.abs(payload.ea - live.enabledAtMs) < 1000;
}
