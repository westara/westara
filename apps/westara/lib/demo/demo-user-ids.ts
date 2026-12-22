import "server-only";

import { and, eq, inArray, sql } from "drizzle-orm";

import { type CaptainDb, withUserDb } from "@/lib/db";
import { users } from "@/lib/db/auth-schema";
import { householdMembers, households } from "@/lib/db/domain-schema";
import { logger } from "@/lib/logger";

import { notDemoUserSql } from "./not-demo-tenant-sql";

/**
 * Subset of `userIds` that are demo tenants (demo email, demo owner, or
 * member of an is_demo household). Same predicate as `notDemoUserSql`.
 * A lookup failure returns an empty set so a real book is never treated as demo.
 */
export async function demoUserIdsIn(
  db: CaptainDb,
  userIds: readonly string[],
): Promise<Set<string>> {
  const ids = [...new Set(userIds.filter((id) => id.length > 0))];
  if (ids.length === 0) return new Set();
  try {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          inArray(users.id, ids),
          sql`not (${notDemoUserSql(sql`${users.id}`)})`,
        ),
      );
    return new Set(rows.map((row) => row.id));
  } catch (err) {
    logger.warn("demo.user_ids_lookup_failed", {
      message: err instanceof Error ? err.message : String(err),
    });
    return new Set();
  }
}

/**
 * True when this user belongs to an is_demo household.
 * A lookup failure stays false so a real book keeps its sidebar descriptions.
 */
export async function actorBelongsToDemoHousehold(
  userId: string,
): Promise<boolean> {
  if (!userId) return false;
  try {
    return await withUserDb(userId, async (db) => {
      const rows = await db
        .select({ isDemo: households.isDemo })
        .from(householdMembers)
        .innerJoin(households, eq(householdMembers.householdId, households.id))
        .where(eq(householdMembers.userId, userId));
      return rows.some((row) => row.isDemo);
    });
  } catch (err) {
    logger.warn("demo.actor_lookup_failed", {
      message: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}
