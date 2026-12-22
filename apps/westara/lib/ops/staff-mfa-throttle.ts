import "server-only";

import { and, eq, gte } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

const ATTEMPT_ACTION = "ops_mfa_attempt";

/**
 * Logical action labels for metadata. All scopes share one TOTP attempt
 * budget per user (see entityKey).
 */
export type OpsMfaThrottleScope = "mfa_verify" | "mfa_recovery" | "mfa_manage";

/** Shared budget: 5 failed TOTP/recovery attempts per 15 minutes across all MFA actions. */
const SHARED_MAX = 5;
const SHARED_WINDOW_MS = 15 * 60_000;

export class OpsMfaRateLimitError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("RATE_LIMITED");
    this.name = "OpsMfaRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

function isThrottleSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

/** Single bucket so verify / recovery / manage cannot stack separate limits. */
function entityKey(userId: string): string {
  return `mfa_totp:${userId}`;
}

export async function assertWithinOpsMfaRateLimit(
  _scope: OpsMfaThrottleScope,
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
    throw new OpsMfaRateLimitError(SHARED_WINDOW_MS);
  }
}

export async function recordOpsMfaAttempt(
  scope: OpsMfaThrottleScope,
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

export async function clearOpsMfaAttempts(
  _scope: OpsMfaThrottleScope,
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

export function retryAfterMinutes(error: OpsMfaRateLimitError): number {
  return Math.max(1, Math.ceil(error.retryAfterMs / 60_000));
}
