import "server-only";

import { and, eq } from "drizzle-orm";

import { getUserTokenVersion } from "@/lib/auth/token-version";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { staffMfa } from "@/lib/db/staff-schema";
import { authSecret } from "@/lib/env";
import {
  createStaffMfaSessionGrant,
  parseStaffMfaSessionGrant,
  type StaffMfaSessionGrantClaims,
  staffMfaSessionGrantClaimsMatch,
} from "@/lib/ops/staff-mfa-session-grant";

const GRANT_USED_ACTION = "ops_mfa_grant_used";

function grantEntityType(jti: string): string {
  return `mfa_grant:${jti}`;
}

async function loadStaffMfaGrantClaims(
  userId: string,
): Promise<StaffMfaSessionGrantClaims> {
  const [tokenVersion, mfaRow] = await Promise.all([
    getUserTokenVersion(userId),
    withServiceDb(async (db) => {
      const [row] = await db
        .select({ enabledAt: staffMfa.enabledAt })
        .from(staffMfa)
        .where(eq(staffMfa.userId, userId))
        .limit(1);
      return row ?? null;
    }),
  ]);

  return {
    tokenVersion,
    enabledAtMs: mfaRow?.enabledAt ? mfaRow.enabledAt.getTime() : null,
  };
}

/** Mint grant after successful TOTP (setup complete, session verify, or regenerate). */
export async function mintStaffMfaSessionGrant(
  userId: string,
): Promise<string> {
  const claims = await loadStaffMfaGrantClaims(userId);
  return createStaffMfaSessionGrant(userId, authSecret(), claims);
}

/**
 * Crypto + live claims + single-use jti consume.
 * Returns true only when the grant may flip JWT `staffMfaVerified`.
 */
export async function consumeStaffMfaSessionGrant(input: {
  grant: string;
  userId: string;
  /** JWT tokenVersion at update time. */
  tokenVersion: number | undefined;
}): Promise<boolean> {
  const secret = authSecret();
  const payload = parseStaffMfaSessionGrant(input.grant, input.userId, secret);
  if (!payload) return false;

  if (
    typeof input.tokenVersion === "number" &&
    payload.tv !== input.tokenVersion
  ) {
    return false;
  }

  const live = await loadStaffMfaGrantClaims(input.userId);
  if (!staffMfaSessionGrantClaimsMatch(payload, live)) {
    return false;
  }

  const entityType = grantEntityType(payload.jti);

  return withOwnerDb(async (db) => {
    const existing = await db
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, GRANT_USED_ACTION),
          eq(auditLog.entityType, entityType),
        ),
      )
      .limit(1);

    if (existing.length > 0) return false;

    await db.insert(auditLog).values({
      userId: input.userId,
      action: GRANT_USED_ACTION,
      entityType,
      metadata: { jti: payload.jti, purpose: "staff_mfa_session" },
    });

    return true;
  });
}
