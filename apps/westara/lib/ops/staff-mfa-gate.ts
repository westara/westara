import "server-only";

import { isStaffMfaEnabled } from "@/lib/ops/staff-mfa";
import {
  resolveStaffMfaGateFromState,
  type StaffMfaGateResult,
} from "@/lib/ops/staff-mfa-gate-shared";

export type { StaffMfaGateResult };

export async function resolveStaffMfaGate(
  userId: string,
  jwtVerified: boolean,
): Promise<StaffMfaGateResult> {
  const mfaEnabled = await isStaffMfaEnabled(userId);
  return resolveStaffMfaGateFromState({ mfaEnabled, jwtVerified });
}
