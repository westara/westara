/**
 * Pure presentation helpers for staff MFA auth gate UI.
 * Keep free of React / next-auth — unit-tested.
 *
 * Recovery typing uses `formatRecoveryCode` from staff-mfa-recovery-shared
 * (display only). Server always re-normalizes via `normalizeRecoveryCodeInput`.
 */

import type { StaffMfaStatus } from "@/lib/ops/staff-mfa-shared";

/** Digits only, max 6 — for TOTP input + paste. */
export function normalizeStaffMfaTotpInput(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, 6);
}

/**
 * When to show the TOTP field on the MFA gate.
 * Includes `pending` without a QR in state so a page refresh mid-setup can still
 * complete with the existing secret (without forcing a new QR that rotates it).
 */
export function shouldShowStaffMfaTotpForm(input: {
  status: StaffMfaStatus;
  showQr: boolean;
  useRecovery: boolean;
  isLoading: boolean;
  isError: boolean;
}): boolean {
  if (input.isLoading || input.isError || input.useRecovery) return false;
  return (
    input.status === "enabled" || input.status === "pending" || input.showQr
  );
}

/**
 * Extract TOTP secret from an otpauth URI for manual entry fallback.
 * Returns null when the URI is missing or has no secret param.
 */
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

/** Card subtitle by MFA status — short caption, no trailing period. */
export function staffMfaGateDescription(
  status: StaffMfaStatus,
  options?: {
    showingQr?: boolean;
    useRecovery?: boolean;
    /** Status fetch failed — avoid implying setup when status is unknown. */
    statusError?: boolean;
  },
): string {
  if (options?.statusError) {
    return "Could not load MFA status";
  }
  if (options?.useRecovery) {
    return "Enter a one-time recovery code to reset authenticator setup";
  }
  if (options?.showingQr) {
    return "Scan the QR, then enter the 6-digit code from your authenticator app";
  }
  if (status === "pending") {
    return "Enter the 6-digit code from your authenticator, or show the QR again";
  }
  if (status === "disabled") {
    return "One-time authenticator setup required for operator console access";
  }
  return "Authenticator app required for operator console access";
}
