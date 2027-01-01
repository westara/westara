import "server-only";

import { eq, sql } from "drizzle-orm";

import { isAuthUserUuid } from "@/lib/auth/auth-signin-side-effects-shared";
import { withOwnerDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { logger } from "@/lib/logger";

/**
 * Record the Europe/Berlin active day for every household the user belongs to.
 * Idempotent via primary key `(household_id, day)` — at most one row per
 * household per Berlin day. Non-blocking / failure-tolerant.
 */
export async function recordHouseholdActiveDay(
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  if (!isAuthUserUuid(userId)) return;
  const isoNow = now.toISOString();
  try {
    await withOwnerDb(async (db) => {
      await db.execute(sql`
        INSERT INTO household_login_days (household_id, day)
        SELECT h.id, (timezone('Europe/Berlin', ${isoNow}::timestamptz))::date
        FROM households h
        WHERE h.owner_id = ${userId}::uuid
           OR EXISTS (
             SELECT 1
             FROM household_members m
             WHERE m.household_id = h.id
               AND m.user_id = ${userId}::uuid
           )
        ON CONFLICT DO NOTHING
      `);
    });
  } catch (error) {
    logger.warn("auth.login_day.failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Bump explicit last-activity timestamp on successful sign-in. */
export async function touchUserLastSeen(userId: string): Promise<void> {
  if (!isAuthUserUuid(userId)) return;
  const now = new Date();
  try {
    await withOwnerDb(async (db) => {
      await db
        .update(users)
        .set({ lastSeenAt: now })
        .where(eq(users.id, userId));
    });
  } catch (error) {
    logger.warn("auth.last_seen.failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
  }

  await recordHouseholdActiveDay(userId, now);
}
