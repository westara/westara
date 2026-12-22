import "server-only";

import { eq, sql } from "drizzle-orm";

import { MISSING_USER_TOKEN_VERSION } from "@/lib/auth/token-version-shared";
import { withServiceDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";

export {
  isCaptainSessionTokenValid,
  isRevokeOthersReissueStillValid,
  MISSING_USER_TOKEN_VERSION,
  normalizeJwtTokenVersion,
  REVOKE_OTHERS_REISSUE_GRACE_MS,
  revokeOthersReissueUntil,
} from "@/lib/auth/token-version-shared";

// Lightweight per-process cache for tokenVersion.
// Changes are rare (password/email changes), so short TTL + explicit invalidation on bump
// eliminates a DB roundtrip on every proxy request (huge for page/API perf).
// Keep short: multi-instance can lag after tenant delete until TTL expires.
const tokenVersionCache = new Map<string, { version: number; ts: number }>();
const TOKEN_VERSION_CACHE_TTL_MS = 15_000;

/**
 * Live read of users.token_version.
 * Connection retries live inside withServiceDb (invalidate owner pool + one retry).
 */
async function fetchUserTokenVersion(userId: string): Promise<number> {
  const row = await withServiceDb(async (db) => {
    const [found] = await db
      .select({ tokenVersion: users.tokenVersion })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    return found ?? null;
  });
  // Must not collapse "missing user" to 0 — that equals default JWT tokenVersion
  // and leaves zombie sessions after ops tenant delete.
  if (!row) return MISSING_USER_TOKEN_VERSION;
  return row.tokenVersion;
}

/**
 * Live DB read (bypasses process cache). Use when deciding whether a session
 * still maps to a real account (getSession / API auth).
 */
export async function getLiveUserTokenVersion(userId: string): Promise<number> {
  const version = await fetchUserTokenVersion(userId);
  if (version === MISSING_USER_TOKEN_VERSION) {
    tokenVersionCache.delete(userId);
    return version;
  }
  tokenVersionCache.set(userId, { version, ts: Date.now() });
  return version;
}

export async function getUserTokenVersion(userId: string): Promise<number> {
  const cached = tokenVersionCache.get(userId);
  const now = Date.now();
  if (cached && now - cached.ts < TOKEN_VERSION_CACHE_TTL_MS) {
    return cached.version;
  }
  return getLiveUserTokenVersion(userId);
}

/** True when the users row still exists (uncached). */
export async function captainUserAccountExists(
  userId: string,
): Promise<boolean> {
  const version = await getLiveUserTokenVersion(userId);
  return version !== MISSING_USER_TOKEN_VERSION;
}

/** Drop local cache entry (same isolate) after password change or tenant wipe. */
export function invalidateUserTokenVersionCache(userId: string): void {
  tokenVersionCache.delete(userId);
}

/** Invalidates all outstanding JWT sessions for the captain. */
export async function bumpUserTokenVersion(userId: string): Promise<void> {
  await withServiceDb(async (db) => {
    await db
      .update(users)
      .set({ tokenVersion: sql`${users.tokenVersion} + 1` })
      .where(eq(users.id, userId));
  });
  // Invalidate cache immediately so subsequent requests see the bump
  tokenVersionCache.delete(userId);
}
