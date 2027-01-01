import "server-only";

import { createHmac } from "node:crypto";

import { and, count, eq, gte, sql } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import { auditLog } from "@/lib/db/domain-schema";

/**
 * Unauthenticated brute-force throttle for pre-session flows (credential
 * login, registration, magic-link requests, verification mail, aggregator
 * callbacks).
 *
 * Attempts are stored as rows in `audit_log` with a NULL `user_id`, which the
 * audit-log RLS policy permits for the `public` role. The throttle key (email,
 * IP, or both) is HMAC-SHA-256 keyed before storage so no raw PII lands in the
 * audit trail, and the stored value cannot be reversed by hashing the IPv4
 * space without the server secret.
 */

/** Fixed label: the throttle key is derived from the auth secret, never reused as-is. */
const THROTTLE_KEY_LABEL = "westara-auth-throttle-key-v1";

/**
 * Per-deployment key: HMAC(NEXTAUTH_SECRET ?? AUTH_SECRET, label). Derived
 * lazily so tests can set the env. No daily rotation: windows span midnight
 * and rows are purged after 7 days, so rotation would only reset live budgets.
 */
export function throttleHashKey(): Buffer {
  const secret = (
    process.env.NEXTAUTH_SECRET ??
    process.env.AUTH_SECRET ??
    ""
  ).trim();
  return createHmac("sha256", secret).update(THROTTLE_KEY_LABEL).digest();
}

const ATTEMPT_ACTION = "auth_attempt";

export type AuthThrottleScope =
  | "login"
  | "login_account"
  | "register"
  | "magic_link"
  | "magic_link_ip"
  /** Six-digit code from the sign-in letter: per address, per day, per IP. */
  | "email_code"
  | "email_code_day"
  | "email_code_ip"
  /** Passkeys: challenges and answers per IP, changes per person. */
  | "passkey_options_ip"
  | "passkey_verify_ip"
  | "passkey_manage"
  /** "Confirm with passkey": challenges and answers per person. */
  | "passkey_confirm"
  | "verify_email"
  | "verification_email_send"
  | "bank_ais_callback"
  | "session_revoke_others"
  | "referral_pending"
  /** Public § 312k / § 356a declarations (no login) — per IP and per e-mail. */
  | "contract_request_ip"
  | "contract_request_email"
  /** Anonymous MCP discovery (`initialize`, `tools/list`, `ping`). Per IP. */
  | "mcp_discovery_ip";

type ThrottleConfig = { max: number; windowMs: number };

const AUTH_RATE_LIMITS: Record<AuthThrottleScope, ThrottleConfig> = {
  login: { max: 5, windowMs: 15 * 60_000 },
  /** Email-only budget so rotating IPs cannot brute-force a single account. */
  login_account: { max: 20, windowMs: 15 * 60_000 },
  register: { max: 5, windowMs: 60 * 60_000 },
  magic_link: { max: 5, windowMs: 15 * 60_000 },
  /** Per-IP cap so one client cannot probe many addresses. */
  magic_link_ip: { max: 5, windowMs: 15 * 60_000 },
  /** Known and unknown addresses alike. When it is spent, the link still works. */
  email_code: { max: 5, windowMs: 15 * 60_000 },
  email_code_day: { max: 20, windowMs: 24 * 60 * 60_000 },
  email_code_ip: { max: 20, windowMs: 15 * 60_000 },
  /** The sign-in page asks for one on load, for the browser's own list. */
  passkey_options_ip: { max: 60, windowMs: 15 * 60_000 },
  passkey_verify_ip: { max: 20, windowMs: 15 * 60_000 },
  passkey_manage: { max: 20, windowMs: 15 * 60_000 },
  /** Two per confirmation. */
  passkey_confirm: { max: 20, windowMs: 15 * 60_000 },
  verify_email: { max: 5, windowMs: 15 * 60_000 },
  /** Per-recipient cap on verification mails regardless of requesting IP. */
  verification_email_send: { max: 5, windowMs: 60 * 60_000 },
  /** Unauthenticated aggregator callback, keyed by connection ref + IP. */
  bank_ais_callback: { max: 10, windowMs: 15 * 60_000 },
  /** Signed-in "sign out all other devices". Keyed by user id. */
  session_revoke_others: { max: 10, windowMs: 15 * 60_000 },
  /** Anonymous OAuth referral ticket. Keyed by IP hash. Not a code oracle. */
  referral_pending: { max: 30, windowMs: 60 * 60_000 },
  contract_request_ip: { max: 10, windowMs: 60 * 60_000 },
  contract_request_email: { max: 5, windowMs: 60 * 60_000 },
  /** Anonymous MCP discovery. 30 requests per minute per IP. */
  mcp_discovery_ip: { max: 30, windowMs: 60_000 },
};

/** Thrown when an auth flow exceeds its rolling-window attempt budget. */
export class AuthRateLimitError extends Error {
  readonly retryAfterMs: number;

  constructor(retryAfterMs: number) {
    super("RATE_LIMITED");
    this.name = "AuthRateLimitError";
    this.retryAfterMs = retryAfterMs;
  }
}

function isThrottleSkipped(): boolean {
  return (
    process.env.E2E_SKIP_RATE_LIMITS === "true" ||
    process.env.NODE_ENV === "development"
  );
}

export function entityKey(
  scope: AuthThrottleScope,
  identifier: string,
): string {
  const hash = createHmac("sha256", throttleHashKey())
    .update(`${scope}:${identifier.trim().toLowerCase()}`)
    .digest("hex");
  return `${scope}:${hash}`;
}

/**
 * Throws {@link AuthRateLimitError} when the identifier has reached the attempt
 * limit for the scope within its rolling window. No-op in dev / E2E.
 */
export async function assertWithinAuthRateLimit(
  scope: AuthThrottleScope,
  identifier: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const { max, windowMs } = AUTH_RATE_LIMITS[scope];
  const since = new Date(Date.now() - windowMs);
  const key = entityKey(scope, identifier);

  const [row] = await withOwnerDb((db) =>
    db
      .select({ attempts: count() })
      .from(auditLog)
      .where(
        and(
          eq(auditLog.action, ATTEMPT_ACTION),
          eq(auditLog.entityType, key),
          gte(auditLog.createdAt, since),
        ),
      ),
  );

  if ((row?.attempts ?? 0) >= max) {
    throw new AuthRateLimitError(windowMs);
  }
}

/** Records a failed attempt against the scope/identifier counter. */
export async function recordAuthAttempt(
  scope: AuthThrottleScope,
  identifier: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const key = entityKey(scope, identifier);
  await withOwnerDb((db) =>
    db.insert(auditLog).values({
      userId: null,
      action: ATTEMPT_ACTION,
      entityType: key,
      metadata: { scope },
    }),
  );
}

/**
 * Atomic check + record: one transaction holding a per-key advisory lock, so
 * concurrent requests cannot all pass a check that only one should pass.
 * Throws {@link AuthRateLimitError} (nothing recorded) when over the limit.
 * No-op in dev / E2E.
 */
export async function consumeAuthRateLimit(
  scope: AuthThrottleScope,
  identifier: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const { max, windowMs } = AUTH_RATE_LIMITS[scope];
  const since = new Date(Date.now() - windowMs);
  const key = entityKey(scope, identifier);

  const allowed = await withOwnerDb((db) =>
    db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${`auth-throttle:${key}`}))`,
      );
      const [row] = await tx
        .select({ n: count() })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.action, ATTEMPT_ACTION),
            eq(auditLog.entityType, key),
            gte(auditLog.createdAt, since),
          ),
        );
      if ((row?.n ?? 0) >= max) return false;
      await tx.insert(auditLog).values({
        userId: null,
        action: ATTEMPT_ACTION,
        entityType: key,
        metadata: { scope },
      });
      return true;
    }),
  );

  if (!allowed) throw new AuthRateLimitError(windowMs);
}

/**
 * Records an attempt and returns `true` while under budget; returns `false`
 * without recording once the limit is reached. For silent anti-enumeration
 * paths that must keep the same response shape when throttled.
 */
export async function consumeAuthAttemptBudget(
  scope: AuthThrottleScope,
  identifier: string,
): Promise<boolean> {
  try {
    await consumeAuthRateLimit(scope, identifier);
    return true;
  } catch (error) {
    if (error instanceof AuthRateLimitError) return false;
    throw error;
  }
}

/** Clears the counter after a successful auth so legitimate users reset. */
export async function clearAuthAttempts(
  scope: AuthThrottleScope,
  identifier: string,
): Promise<void> {
  if (isThrottleSkipped()) return;

  const key = entityKey(scope, identifier);
  await withOwnerDb((db) =>
    db
      .delete(auditLog)
      .where(
        and(eq(auditLog.action, ATTEMPT_ACTION), eq(auditLog.entityType, key)),
      ),
  );
}

/** Minutes to surface in user-facing "try again later" copy. */
export function retryAfterMinutes(error: AuthRateLimitError): number {
  return Math.max(1, Math.ceil(error.retryAfterMs / 60_000));
}
