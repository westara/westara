import "server-only";

import { inArray, sql } from "drizzle-orm";

import { SIGNUP_ATTRIBUTION_DUE_SQL } from "@/lib/captain/auth/signup-attribution-retention-shared";
import {
  RETENTION_PURGE_BATCH,
  RETENTION_PURGE_MAX_BATCHES,
} from "@/lib/captain/feedback/feedback-retention-shared";
import { withServiceDb } from "@/lib/db";
import { signupAttributions } from "@/lib/db/auth-schema";

export type SignupAttributionPurgeResult = {
  deleted: number;
};

function dueClause(now: Date) {
  const [before, after] = SIGNUP_ATTRIBUTION_DUE_SQL.split("$NOW");
  if (after == null) {
    throw new Error("signup attribution purge predicate is missing $NOW");
  }
  return sql`${sql.raw(before)} ${now} ${sql.raw(after)}`;
}

/** Delete sign-up attribution rows written at least 12 calendar months ago. Counts only. */
export async function purgeExpiredSignupAttributions(
  now = new Date(),
): Promise<SignupAttributionPurgeResult> {
  const whereDue = dueClause(now);
  let deleted = 0;
  for (let batch = 0; batch < RETENTION_PURGE_MAX_BATCHES; batch++) {
    const removed = await withServiceDb(async (db) => {
      const due = await db
        .select({ userId: signupAttributions.userId })
        .from(signupAttributions)
        .where(whereDue)
        .orderBy(signupAttributions.createdAt)
        .limit(RETENTION_PURGE_BATCH);
      if (due.length === 0) return 0;
      const rows = await db
        .delete(signupAttributions)
        .where(
          inArray(
            signupAttributions.userId,
            due.map((row) => row.userId),
          ),
        )
        .returning({ userId: signupAttributions.userId });
      return rows.length;
    });
    deleted += removed;
    if (removed < RETENTION_PURGE_BATCH) break;
  }
  return { deleted };
}
