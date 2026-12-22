import type { StaffMfaStatus } from "@/lib/ops/staff-mfa-shared";
import type { StaffRole } from "@/lib/ops/staff-roles-shared";

export type StaffDirectoryRow = {
  userId: string;
  email: string;
  name: string | null;
  roles: StaffRole[];
  note: string | null;
  mfaStatus: StaffMfaStatus;
  lastSeenAt: string | null;
  legacyEnvFallback: boolean;
  revoked: boolean;
  revokedAt: string | null;
};

/** Aggregate MFA posture for active (non-revoked) staff — UI summary only. */
export type StaffMfaPosture = {
  activeCount: number;
  enabledCount: number;
  pendingCount: number;
  disabledCount: number;
  legacyEnvCount: number;
  /** True when any active staff lacks enabled MFA. */
  needsAttention: boolean;
  detail: string;
};

export function buildStaffMfaPosture(
  staff: readonly StaffDirectoryRow[],
): StaffMfaPosture {
  let enabledCount = 0;
  let pendingCount = 0;
  let disabledCount = 0;
  let legacyEnvCount = 0;
  let activeCount = 0;

  for (const row of staff) {
    if (row.revoked) continue;
    activeCount += 1;
    if (row.legacyEnvFallback) legacyEnvCount += 1;
    if (row.mfaStatus === "enabled") enabledCount += 1;
    else if (row.mfaStatus === "pending") pendingCount += 1;
    else disabledCount += 1;
  }

  const needsAttention =
    activeCount > 0 && (pendingCount > 0 || disabledCount > 0);

  let detail: string;
  if (activeCount === 0) {
    detail = "No active staff rows";
  } else if (!needsAttention) {
    detail = `All ${activeCount} active operator${activeCount === 1 ? "" : "s"} have MFA enabled`;
  } else {
    const gaps = [
      disabledCount > 0 ? `${disabledCount} not set up` : null,
      pendingCount > 0 ? `${pendingCount} setup pending` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    detail = `${enabledCount}/${activeCount} MFA enabled · ${gaps}`;
  }

  if (legacyEnvCount > 0) {
    detail += ` · ${legacyEnvCount} env fallback`;
  }

  return {
    activeCount,
    enabledCount,
    pendingCount,
    disabledCount,
    legacyEnvCount,
    needsAttention,
    detail,
  };
}
