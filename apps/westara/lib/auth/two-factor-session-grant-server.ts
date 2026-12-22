import "server-only";

import { eq } from "drizzle-orm";

import { getLiveUserTokenVersion } from "@/lib/auth/token-version";
import {
  type CaptainTwoFactorSessionGrantClaims,
  captainTwoFactorSessionGrantClaimsMatch,
  createCaptainTwoFactorSessionGrant,
  parseCaptainTwoFactorSessionGrant,
} from "@/lib/auth/two-factor-session-grant";
import { withOwnerDb, withServiceDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";
import { isPostgresUniqueViolation } from "@/lib/db/postgres-error-shared";
import { captainTotp } from "@/lib/db/two-factor-schema";
import { authSecret } from "@/lib/env";

const GRANT_USED_ACTION = "auth_two_factor_grant_used";

function grantEntityType(jti: string): string {
  return `captain_totp_grant:${jti}`;
}

async function loadGrantClaims(
  userId: string,
): Promise<CaptainTwoFactorSessionGrantClaims> {
  const [tokenVersion, totpRow] = await Promise.all([
    getLiveUserTokenVersion(userId),
    withServiceDb(async (db) => {
      const [row] = await db
        .select({ enabledAt: captainTotp.enabledAt })
        .from(captainTotp)
        .where(eq(captainTotp.userId, userId))
        .limit(1);
      return row ?? null;
    }),
  ]);

  return {
    tokenVersion,
    enabledAtMs: totpRow?.enabledAt ? totpRow.enabledAt.getTime() : null,
  };
}

export async function mintCaptainTwoFactorSessionGrant(
  userId: string,
): Promise<string> {
  const claims = await loadGrantClaims(userId);
  return createCaptainTwoFactorSessionGrant(userId, authSecret(), claims);
}

export async function consumeCaptainTwoFactorSessionGrant(input: {
  grant: string;
  userId: string;
  tokenVersion: number | undefined;
}): Promise<boolean> {
  const secret = authSecret();
  const payload = parseCaptainTwoFactorSessionGrant(
    input.grant,
    input.userId,
    secret,
  );
  if (!payload) return false;

  if (
    typeof input.tokenVersion === "number" &&
    payload.tv !== input.tokenVersion
  ) {
    return false;
  }

  const live = await loadGrantClaims(input.userId);
  if (!captainTwoFactorSessionGrantClaimsMatch(payload, live)) {
    return false;
  }

  const entityType = grantEntityType(payload.jti);

  return withOwnerDb(async (db) => {
    try {
      await db.insert(auditLog).values({
        userId: input.userId,
        action: GRANT_USED_ACTION,
        entityType,
        metadata: { jti: payload.jti, purpose: "captain_two_factor_session" },
      });
      return true;
    } catch (error) {
      if (isPostgresUniqueViolation(error)) return false;
      throw error;
    }
  });
}
