/** Client-safe recovery code helpers. */

export const STAFF_MFA_RECOVERY_CODE_COUNT = 10;

/** Normalize user input: strip dashes/spaces, lowercase. */
export function normalizeRecoveryCodeInput(raw: string): string {
  return raw.replace(/[\s-]/g, "").toLowerCase();
}

/** Canonical recovery payload length (8 charset chars → display `xxxx-xxxx`). */
export const STAFF_MFA_RECOVERY_CODE_RAW_LENGTH = 8;

/** Display format for generated codes (xxxx-xxxx). Caps at 8 payload chars. */
export function formatRecoveryCode(raw: string): string {
  const normalized = normalizeRecoveryCodeInput(raw).slice(
    0,
    STAFF_MFA_RECOVERY_CODE_RAW_LENGTH,
  );
  if (normalized.length <= 4) return normalized;
  return `${normalized.slice(0, 4)}-${normalized.slice(4)}`;
}

/** True when typed recovery input has a full 8-char payload (hyphen optional). */
export function isStaffMfaRecoveryCodeReady(raw: string): boolean {
  return (
    normalizeRecoveryCodeInput(raw).length >= STAFF_MFA_RECOVERY_CODE_RAW_LENGTH
  );
}
