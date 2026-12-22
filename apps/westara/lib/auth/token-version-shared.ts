/**
 * Pure session-token version helpers (no DB / server-only).
 * Used by proxy + unit tests.
 */

/**
 * Sentinel when the `users` row is gone (tenant wipe / purge).
 * Real JWT `tokenVersion` values are always >= 0.
 */
export const MISSING_USER_TOKEN_VERSION = -1;

/**
 * Whether a JWT session version is still valid against the live DB value.
 * Deleted accounts always fail (missing-user sentinel).
 */
export function isCaptainSessionTokenValid(
  sessionVersion: number,
  currentVersion: number,
): boolean {
  if (currentVersion === MISSING_USER_TOKEN_VERSION) return false;
  if (!Number.isFinite(sessionVersion) || sessionVersion < 0) return false;
  if (!Number.isFinite(currentVersion) || currentVersion < 0) return false;
  return sessionVersion === currentVersion;
}

/**
 * How long the kept device may still present the previous token_version
 * after revoke-others. The reissued cookie is on the response; a request
 * already in flight still has the old one. Other devices are revoked in
 * the same write, so they do not get this window.
 */
export const REVOKE_OTHERS_REISSUE_GRACE_MS = 30_000;

export function revokeOthersReissueUntil(now: Date): Date {
  return new Date(now.getTime() + REVOKE_OTHERS_REISSUE_GRACE_MS);
}

/**
 * Exact version match, or the kept sid one version behind while its
 * reissue window is open. A missing user, a revoked sid, a window that
 * has ended, or a gap larger than one version stays signed out.
 */
export function isRevokeOthersReissueStillValid(input: {
  sessionVersion: number;
  currentVersion: number;
  sidActive: boolean;
  reissueUntil: Date | null;
  now: Date;
}): boolean {
  if (isCaptainSessionTokenValid(input.sessionVersion, input.currentVersion)) {
    return true;
  }
  if (!input.sidActive || input.reissueUntil == null) return false;
  if (!(input.reissueUntil instanceof Date)) return false;
  if (Number.isNaN(input.reissueUntil.getTime())) return false;
  if (input.now.getTime() >= input.reissueUntil.getTime()) return false;
  return input.sessionVersion === input.currentVersion - 1;
}

/** Normalize JWT claim to a non-negative session version (default 0). */
export function normalizeJwtTokenVersion(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : 0;
}
