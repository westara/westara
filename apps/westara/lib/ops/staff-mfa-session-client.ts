"use client";

import type { Session } from "next-auth";

import {
  isStaffMfaJwtVerified,
  STAFF_MFA_SESSION_REFRESH_FAILED,
} from "@/lib/ops/staff-mfa-session-shared";

export type StaffMfaSessionUpdater = (data: {
  staffMfaVerified: boolean;
  /** Server-issued HMAC grant from a successful TOTP verify. */
  staffMfaGrant?: string;
}) => Promise<Session | null | undefined>;

/**
 * Marks the JWT as MFA-verified (only when `mfaGrant` validates server-side),
 * confirms the flag round-tripped, then hard-navigates so proxy.ts reads the
 * refreshed session cookie (soft router.push can race).
 */
export async function completeStaffMfaSessionAndNavigate(input: {
  update: StaffMfaSessionUpdater;
  callbackUrl: string;
  /** Required — from POST /api/ops/mfa/verify or regenerate after TOTP success. */
  mfaGrant: string;
  onError: (message: string) => void;
  onVerified?: () => void;
}): Promise<boolean> {
  if (!input.mfaGrant.trim()) {
    input.onError(STAFF_MFA_SESSION_REFRESH_FAILED);
    return false;
  }

  const session = await input.update({
    staffMfaVerified: true,
    staffMfaGrant: input.mfaGrant,
  });
  if (!isStaffMfaJwtVerified(session)) {
    input.onError(STAFF_MFA_SESSION_REFRESH_FAILED);
    return false;
  }

  input.onVerified?.();
  window.location.assign(input.callbackUrl);
  return true;
}
