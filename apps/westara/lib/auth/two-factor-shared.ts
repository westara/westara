/** Client-safe captain 2FA helpers (no DB / secrets). */

export type CaptainTwoFactorStatus = "disabled" | "pending" | "enabled";

export const CAPTAIN_TOTP_RECOVERY_CODE_COUNT = 10;
export const CAPTAIN_TOTP_RECOVERY_CODE_RAW_LENGTH = 8;

export function normalizeRecoveryCodeInput(raw: string): string {
  return raw.replace(/[\s-]/g, "").toLowerCase();
}

export function formatRecoveryCode(raw: string): string {
  const normalized = normalizeRecoveryCodeInput(raw).slice(
    0,
    CAPTAIN_TOTP_RECOVERY_CODE_RAW_LENGTH,
  );
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

export function isCaptainTwoFactorRecoveryCodeReady(raw: string): boolean {
  return (
    normalizeRecoveryCodeInput(raw).length >=
    CAPTAIN_TOTP_RECOVERY_CODE_RAW_LENGTH
  );
}

export type CaptainTwoFactorSessionLike =
  | {
      twoFactorEnabled?: boolean;
      twoFactorSatisfied?: boolean;
    }
  | null
  | undefined;

/** True when a JWT exists but TOTP has not been completed this login. */
export function isCaptainTwoFactorPendingSession(
  session: CaptainTwoFactorSessionLike,
): boolean {
  return (
    session?.twoFactorEnabled === true && session.twoFactorSatisfied !== true
  );
}

/**
 * Enrolment confirm is done only when the JWT says 2FA is on and this
 * session passed it. A pre-enrolment cookie is satisfied without being enabled.
 */
export function isCaptainTwoFactorSessionReady(
  session: CaptainTwoFactorSessionLike,
): boolean {
  return (
    session?.twoFactorEnabled === true && session.twoFactorSatisfied === true
  );
}

/**
 * Paths a pending-2FA JWT may hit. Everything else must 401 / redirect to login.
 * `/login` and `/api/auth/*` (session.update / sign-out) stay reachable.
 * Verify is a protected path so proxy enforces `tokenVersion`.
 */
export function isCaptainTwoFactorPendingAllowedPath(path: string): boolean {
  if (path === "/login") return true;
  if (path.startsWith("/api/auth/")) return true;
  if (path === "/api/two-factor/verify") return true;
  return false;
}

/**
 * JWT claims when 2FA status is known, or unknown (fail closed).
 *
 * `bothFactors`: a passkey sign-in. The server refuses one unless the device
 * checked the person, so it stands for both factors and no code is asked.
 */
export function captainTwoFactorJwtClaimsFromStatus(
  enabled: boolean | "unknown",
  bothFactors = false,
): { twoFactorEnabled: boolean; twoFactorSatisfied: boolean } {
  if (bothFactors) {
    return { twoFactorEnabled: enabled !== false, twoFactorSatisfied: true };
  }
  if (enabled === "unknown") {
    return { twoFactorEnabled: true, twoFactorSatisfied: false };
  }
  return {
    twoFactorEnabled: enabled,
    twoFactorSatisfied: !enabled,
  };
}

export type CaptainTwoFactorSettingsSnapshot = {
  entitled: boolean;
  status: CaptainTwoFactorStatus;
  unusedRecoveryCodes: number;
};

export function parseOtpauthSecret(
  otpauthUri: string | null | undefined,
): string | null {
  if (!otpauthUri?.startsWith("otpauth://")) return null;
  try {
    const url = new URL(otpauthUri);
    const secret = url.searchParams.get("secret")?.trim();
    return secret && secret.length > 0 ? secret : null;
  } catch {
    return null;
  }
}
