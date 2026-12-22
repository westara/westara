import "server-only";

import { and, eq, gte } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

const ATTEMPT_ACTION = "auth_two_factor_attempt";

export type CaptainTwoFactorThrottleScope =
  | "totp_verify"
  | "totp_recovery"
  | "totp_manage";

const SHARED_MAX = 5;
const SHARED_WINDOW_MS = 15 * 60_000;

export class CaptainTwoFactorRateLimitError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("RATE_LIMITED");
    this.name = "CaptainTwoFactorRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

function isThrottleSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

function entityKey(userId: string): string {
  return `captain_totp:${userId}`;
}

export async function assertWithinCaptainTwoFactorRateLimit(
  _scope: CaptainTwoFactorThrottleScope,
  userId: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const since = new Date(Date.now() - SHARED_WINDOW_MS);
  const key = entityKey(userId);

  const rows = await withOwnerDb((db) =>
    db
      .select({ id: auditLog.id })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, ATTEMPT_ACTION),
          eq(auditLog.entityType, key),
          gte(auditLog.createdAt, since),
        ),
      ),
  );

  if (rows.length >= SHARED_MAX) {
    throw new CaptainTwoFactorRateLimitError(SHARED_WINDOW_MS);
  }
}

export async function recordCaptainTwoFactorAttempt(
  scope: CaptainTwoFactorThrottleScope,
  userId: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const key = entityKey(userId);
  await withOwnerDb((db) =>
    db.insert(auditLog).values({
      userId,
      action: ATTEMPT_ACTION,
      entityType: key,
      metadata: { scope },
    }),
  );
}

export async function clearCaptainTwoFactorAttempts(
  _scope: CaptainTwoFactorThrottleScope,
  userId: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const key = entityKey(userId);
  await withOwnerDb((db) =>
    db
      .delete(auditLog)
      .where(
        and(eq(auditLog.action, ATTEMPT_ACTION), eq(auditLog.entityType, key)),
      ),
  );
}

export function captainTwoFactorRetryAfterMinutes(
  error: CaptainTwoFactorRateLimitError,
): number {
  return Math.max(1, Math.ceil(error.retryAfterMs / 60_000));
}
